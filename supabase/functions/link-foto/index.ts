// Função de servidor (Supabase Edge Function) que recebe as FOTOS enviadas pelo link do motorista:
//   x-tipo-foto: comprovante  → foto do cupom do abastecimento (obrigatória), bucket privado "comprovantes"
//   x-tipo-foto: checklist    → fotos opcionais do checklist (x-foto-numero 1..3), bucket privado "checklists"
// Quem usa o link não tem login nem acesso ao armazenamento: esta função confere o código do link no banco
// (public.link_conferir_foto, só a chave de serviço chama) e grava a foto com a chave de serviço.
// O lançamento só é aceito depois (link_registrar_abastecimento / link_registrar_checklist) se as fotos estiverem lá.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-codigo-link, x-codigo-envio, x-tipo-foto, x-foto-numero',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const TAMANHO_MAXIMO = 3 * 1024 * 1024;
const BUCKETS: Record<string, string> = { comprovante: 'comprovantes', checklist: 'checklists' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function resposta(status: number, corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  let chaveServico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!chaveServico) {
    try { chaveServico = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'))[0] as string; } catch { /* sem chave */ }
  }
  if (!chaveServico) return resposta(500, { erro: 'Função sem chave de serviço configurada.' });

  const codigo = (req.headers.get('x-codigo-link') ?? '').trim();
  const codigoEnvio = (req.headers.get('x-codigo-envio') ?? '').trim().toLowerCase();
  const tipo = (req.headers.get('x-tipo-foto') ?? 'comprovante').trim();
  const numero = Number(req.headers.get('x-foto-numero') ?? '1');
  if (!codigo || codigo.length > 200 || !UUID.test(codigoEnvio) || !BUCKETS[tipo] || !Number.isInteger(numero)) {
    return resposta(400, { erro: 'Envio inválido. Recarregue a página.' });
  }
  if ((req.headers.get('content-type') ?? '').split(';')[0].trim() !== 'image/jpeg') {
    return resposta(415, { erro: 'Envie uma foto (JPG).' });
  }
  const declarado = Number(req.headers.get('content-length') ?? '0');
  if (declarado > TAMANHO_MAXIMO) return resposta(413, { erro: 'Foto muito grande.' });

  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) return resposta(400, { erro: 'A foto chegou vazia. Tire a foto de novo.' });
  if (bytes.length > TAMANHO_MAXIMO) return resposta(413, { erro: 'Foto muito grande.' });
  // Confere a assinatura do arquivo JPG (não confia só no cabeçalho)
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return resposta(415, { erro: 'Envie uma foto (JPG).' });

  const admin = createClient(url, chaveServico, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: caminho, error: erroConferir } = await admin.rpc('link_conferir_foto', {
    p_codigo: codigo, p_codigo_envio: codigoEnvio, p_tipo: tipo, p_numero: numero,
  });
  if (erroConferir || typeof caminho !== 'string') {
    // P0001: regra do negócio (já registrado, limite do dia); 42501: link inválido ou desativado
    const conhecido = erroConferir?.code === 'P0001' || erroConferir?.code === '42501';
    return resposta(conhecido ? 400 : 500, { erro: conhecido ? erroConferir!.message : 'Não foi possível conferir o link. Tente de novo.' });
  }

  const { error: erroEnvio } = await admin.storage.from(BUCKETS[tipo]).upload(caminho, bytes, {
    contentType: 'image/jpeg', upsert: true,
  });
  if (erroEnvio) {
    console.error('falha ao gravar foto', erroEnvio.message);
    return resposta(502, { erro: 'Não foi possível guardar a foto. Tente de novo.' });
  }
  return resposta(200, { caminho });
});
