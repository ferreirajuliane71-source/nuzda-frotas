// Fotos tiradas no celular: reduz para JPG leve antes de enviar (economiza internet do motorista
// e o espaço do plano grátis do Supabase). Nada é guardado no navegador.
import { chavePublica, supabase, urlFuncao } from './supabase';

/** Calcula o tamanho final mantendo a proporção, com o maior lado limitado a `maximo`. */
export function dimensoes(largura: number, altura: number, maximo: number) {
  const maior = Math.max(largura, altura);
  if (maior <= maximo) return { largura, altura };
  const f = maximo / maior;
  return { largura: Math.round(largura * f), altura: Math.round(altura * f) };
}

async function carregarImagem(arquivo: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { /* tenta pelo <img> */ }
  }
  const endereco = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = endereco;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

/** Converte a foto para JPG com até ~`kb` KB (reduz o tamanho e a qualidade aos poucos). */
export async function comprimirFoto(arquivo: Blob, kb = 200): Promise<Blob> {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha uma foto.');
  let imagem;
  try { imagem = await carregarImagem(arquivo); } catch { throw new Error('Não foi possível abrir a foto. Tire a foto de novo.'); }
  const limite = kb * 1024;
  for (const lado of [1600, 1280, 1024, 800]) {
    const { largura, altura } = dimensoes(imagem.width, imagem.height, lado);
    const tela = document.createElement('canvas');
    tela.width = largura; tela.height = altura;
    const ctx = tela.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(imagem, 0, 0, largura, altura);
    for (const qualidade of [0.8, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/jpeg', qualidade));
      if (blob && blob.size <= limite) return blob;
      if (blob && lado === 800 && qualidade === 0.5) return blob;
    }
  }
  throw new Error('Não foi possível preparar a foto. Tire a foto de novo.');
}

/** Envia uma foto pelo link do motorista (comprovante do abastecimento ou foto do checklist). Devolve o caminho gravado. */
export async function enviarFotoLink(codigo: string, codigoEnvio: string, foto: Blob,
  tipo: 'comprovante' | 'checklist' = 'comprovante', numero = 1): Promise<string> {
  let r: Response;
  try {
    r = await fetch(urlFuncao('link-foto'), {
      method: 'POST',
      headers: { apikey: chavePublica, 'content-type': 'image/jpeg', 'x-codigo-link': codigo, 'x-codigo-envio': codigoEnvio,
        'x-tipo-foto': tipo, 'x-foto-numero': String(numero) },
      body: foto,
    });
  } catch {
    throw new Error('Sem internet no momento. Verifique o sinal.');
  }
  const corpo = await r.json().catch(() => ({})) as { caminho?: string; erro?: string };
  if (!r.ok || !corpo.caminho) throw new Error(corpo.erro ?? 'Não foi possível enviar a foto. Tente de novo.');
  return corpo.caminho;
}

const TIPOS_PAINEL: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** Painel (usuário logado): envia um arquivo para um bucket privado. Fotos viram JPG leve; PDF vai como está. */
async function enviarArquivoPainel(bucket: 'comprovantes' | 'manutencoes' | 'seguros', pasta: string, arquivo: File, limiteMb: number): Promise<string> {
  let corpo: Blob = arquivo;
  let tipo = arquivo.type;
  if (tipo.startsWith('image/')) { corpo = await comprimirFoto(arquivo, 300); tipo = 'image/jpeg'; }
  const ext = TIPOS_PAINEL[tipo];
  if (!ext) throw new Error('Envie uma foto ou um PDF.');
  if (corpo.size > limiteMb * 1024 * 1024) throw new Error(`Arquivo muito grande (máximo ${limiteMb} MB).`);
  const caminho = `${pasta}/${crypto.randomUUID()}.${ext}`;
  // envia os bytes direto (sem formulário), com o tipo do arquivo
  const { error } = await supabase.storage.from(bucket).upload(caminho, await corpo.arrayBuffer(), { contentType: tipo });
  if (error) throw new Error('Não foi possível enviar o arquivo. Tente de novo.');
  return caminho;
}

/** Comprovante de abastecimento enviado pelo painel (até 3 MB). */
export const enviarComprovantePainel = (arquivo: File) => enviarArquivoPainel('comprovantes', 'painel', arquivo, 3);

/** Anexo de manutenção (orçamento, nota fiscal, foto; até 5 MB). Devolve caminho e tamanho gravado. */
export const enviarAnexoManutencao = (arquivo: File) => enviarArquivoPainel('manutencoes', 'm', arquivo, 5);

/** Link temporário (1 hora) para ver um arquivo privado. Quem pode ver é decidido no banco. */
export async function linkArquivo(bucket: 'comprovantes' | 'checklists' | 'manutencoes' | 'seguros', caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(caminho, 3600);
  if (error || !data?.signedUrl) throw new Error('Não foi possível abrir o arquivo.');
  return data.signedUrl;
}
/** PDF de apólice (pasta "a") ou de proposta (pasta "p"), até 10 MB. */
export async function enviarPdfSeguro(pasta: 'a' | 'p', arquivo: File): Promise<string> {
  if (arquivo.type !== 'application/pdf') throw new Error('Envie o arquivo em PDF.');
  return enviarArquivoPainel('seguros', pasta, arquivo, 10);
}
export const linkComprovante = (caminho: string) => linkArquivo('comprovantes', caminho);
