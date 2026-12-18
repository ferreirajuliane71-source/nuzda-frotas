// Função de servidor (Supabase Edge Function) para a administradora gerenciar logins.
// Só ela pode criar usuários, redefinir senhas e bloquear/desbloquear acessos.
// A chave de serviço fica apenas no servidor do Supabase; nunca vai para o navegador.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PERFIS = ['administradora', 'gestor', 'manutencao'] as const;

function resposta(status: number, corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function senhaValida(s: unknown): s is string {
  return typeof s === 'string' && s.length >= 8 && s.length <= 72;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  // Chave de serviço: formato antigo (JWT) ou novo (sb_secret_...), conforme o projeto
  let chaveServico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!chaveServico) {
    try { chaveServico = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'))[0] as string; } catch { /* sem chave */ }
  }
  if (!chaveServico) return resposta(500, { erro: 'Função sem chave de serviço configurada.' });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return resposta(401, { erro: 'Faça login novamente.' });

  const admin = createClient(url, chaveServico, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: quem, error: erroQuem } = await admin.auth.getUser(token);
  if (erroQuem || !quem?.user) return resposta(401, { erro: 'Sessão expirada. Faça login novamente.' });

  const { data: perfil, error: erroPerfil } = await admin.from('usuarios').select('perfil, ativo').eq('id', quem.user.id).maybeSingle();
  if (erroPerfil) {
    // Falha técnica ao ler o perfil (permissão ou chave do servidor): mostra a causa em vez de negar acesso
    console.error('admin-usuarios: erro ao ler perfil', erroPerfil);
    return resposta(500, { erro: `Não foi possível conferir o seu perfil no servidor: ${erroPerfil.message}` });
  }
  if (!perfil || !perfil.ativo || perfil.perfil !== 'administradora') {
    return resposta(403, { erro: 'Somente a administradora pode gerenciar usuários.' });
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta(400, { erro: 'Requisição inválida.' });
  }

  try {
    switch (corpo.acao) {
      case 'criar': {
        const email = String(corpo.email ?? '').trim().toLowerCase();
        const nome = String(corpo.nome ?? '').trim();
        const perfilNovo = String(corpo.perfil ?? '');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resposta(400, { erro: 'E-mail inválido.' });
        if (nome.length < 2) return resposta(400, { erro: 'Informe o nome.' });
        if (!PERFIS.includes(perfilNovo as (typeof PERFIS)[number])) return resposta(400, { erro: 'Perfil inválido.' });
        if (!senhaValida(corpo.senha)) return resposta(400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' });

        const { data, error } = await admin.auth.admin.createUser({
          email,
          password: corpo.senha,
          email_confirm: true,
          app_metadata: { perfil: perfilNovo },
          user_metadata: { nome },
        });
        if (error) {
          const jaExiste = /already|registered|exists/i.test(error.message);
          return resposta(400, { erro: jaExiste ? 'Já existe um usuário com este e-mail.' : error.message });
        }
        // Garante o cadastro no sistema mesmo que o gatilho do banco não tenha rodado
        const { error: erroUsuario } = await admin.from('usuarios')
          .upsert({ id: data.user!.id, nome, email, perfil: perfilNovo }, { onConflict: 'id', ignoreDuplicates: true });
        if (erroUsuario) return resposta(500, { erro: `Login criado, mas houve falha ao registrar o perfil: ${erroUsuario.message}` });
        return resposta(200, { id: data.user?.id });
      }

      case 'redefinir_senha': {
        const id = String(corpo.id ?? '');
        if (!senhaValida(corpo.senha)) return resposta(400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' });
        const { error } = await admin.auth.admin.updateUserById(id, { password: corpo.senha });
        if (error) return resposta(400, { erro: error.message });
        return resposta(200, { ok: true });
      }

      case 'alterar_acesso': {
        // Ativa ou desativa: marca o usuário e bloqueia/desbloqueia o login no Auth
        const id = String(corpo.id ?? '');
        const ativo = corpo.ativo === true;
        if (id === quem.user.id) return resposta(400, { erro: 'Você não pode alterar o seu próprio acesso.' });
        const { error: erroTabela } = await admin.from('usuarios').update({ ativo }).eq('id', id);
        if (erroTabela) return resposta(400, { erro: erroTabela.message });
        const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: ativo ? 'none' : '876000h' });
        if (error) return resposta(400, { erro: error.message });
        return resposta(200, { ok: true });
      }

      default:
        return resposta(400, { erro: 'Ação desconhecida.' });
    }
  } catch (e) {
    return resposta(500, { erro: 'Erro inesperado no servidor. Tente de novo.', detalhe: String(e) });
  }
});
