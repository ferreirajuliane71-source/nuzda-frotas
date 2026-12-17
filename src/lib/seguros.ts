// Seguros: rótulos, comparação apólice × proposta e leitura de texto de PDF (sem serviço pago).
import { normalizarPlaca } from './validacoes';

export const COBERTURAS: Record<string, string> = {
  casco: 'Casco (franquia principal)', colisao: 'Colisão', incendio: 'Incêndio', roubo_furto: 'Roubo e furto',
  danos_materiais: 'Danos materiais a terceiros', danos_corporais: 'Danos corporais', danos_morais: 'Danos morais',
  vidros: 'Vidros', assistencia_24h: 'Assistência 24 horas', guincho: 'Guincho', carroceria: 'Carroceria', bau: 'Baú',
  refrigeracao: 'Equipamento de refrigeração', app: 'Acidentes pessoais de passageiros (APP)', outra: 'Outra cobertura',
};
export const ORDEM_COBERTURAS = Object.keys(COBERTURAS);
export const SITUACAO_COBERTURA: Record<string, string> = { contratada: 'Contratada', nao_contratada: 'Não contratada', nao_informada: 'Não informada' };
export const TIPOS_SEGURO: Record<string, string> = { veicular: 'Seguro veicular', carga: 'Seguro de carga', outro: 'Outra modalidade' };
export const FORMAS_PAGAMENTO: Record<string, string> = {
  boleto: 'Boleto', cartao: 'Cartão de crédito', debito: 'Débito em conta', pix: 'Pix', transferencia: 'Transferência', outro: 'Outra',
};
export const STATUS_APOLICE: Record<string, string> = { vigente: 'Vigente', renovada: 'Renovada', cancelada: 'Cancelada' };
export const STATUS_PROPOSTA: Record<string, string> = { em_analise: 'Em análise', aceita: 'Aceita', recusada: 'Recusada' };
export type SinalSeguro = 'verde' | 'amarelo' | 'laranja' | 'vermelho' | 'cinza';
export const TEXTO_SINAL_SEGURO: Record<string, string> = {
  verde: 'Em dia', amarelo: 'Vence em até 30 dias', laranja: 'Vence em até 15 dias', vermelho: 'Vence hoje ou vencida',
  cinza: 'Pendente de conferência', sem_seguro: 'Sem seguro vigente registrado',
};

// ---------------------------------------------------------------------
// Comparação
// ---------------------------------------------------------------------
export interface CoberturaComparavel { situacao: string; limite: number | null; franquia: number | null }
export type ResultadoComparacao = 'mantida' | 'ampliada' | 'reduzida' | 'excluida' | 'incluida' | 'alterada' | 'nao_confirmada' | 'sem_cobertura';

export const TEXTO_RESULTADO: Record<ResultadoComparacao, string> = {
  mantida: 'Mantida', ampliada: 'Ampliada', reduzida: 'Reduzida', excluida: 'Excluída', incluida: 'Incluída',
  alterada: 'Alterada (melhora e piora)', nao_confirmada: 'Não confirmada', sem_cobertura: 'Sem cobertura nas duas',
};

/**
 * Compara a mesma cobertura na apólice atual e na proposta.
 * Regra: "não informada" nunca vira "excluída" — fica "não confirmada".
 * Limite maior é melhor; franquia menor é melhor.
 */
export function compararCobertura(atual: CoberturaComparavel | undefined, proposta: CoberturaComparavel | undefined): ResultadoComparacao {
  const a = atual?.situacao ?? 'nao_informada';
  const p = proposta?.situacao ?? 'nao_informada';
  if (p === 'nao_informada') return a === 'contratada' || a === 'nao_informada' ? 'nao_confirmada' : 'sem_cobertura';
  if (a === 'contratada' && p === 'nao_contratada') return 'excluida';
  if (a !== 'contratada' && p === 'contratada') return a === 'nao_informada' ? 'nao_confirmada' : 'incluida';
  if (a !== 'contratada' && p !== 'contratada') return a === 'nao_informada' ? 'nao_confirmada' : 'sem_cobertura';
  // as duas contratadas
  let melhor = 0, pior = 0;
  const la = atual?.limite ?? null, lp = proposta?.limite ?? null;
  const fa = atual?.franquia ?? null, fp = proposta?.franquia ?? null;
  if (la != null && lp != null) { if (lp > la) melhor++; else if (lp < la) pior++; }
  if (fa != null && fp != null) { if (fp < fa) melhor++; else if (fp > fa) pior++; }
  const faltaDado = (la == null) !== (lp == null) || (fa == null) !== (fp == null);
  if (melhor && pior) return 'alterada';
  if (melhor) return 'ampliada';
  if (pior) return 'reduzida';
  return faltaDado ? 'nao_confirmada' : 'mantida';
}

export function variacao(atual: number | null | undefined, novo: number | null | undefined): { valor: number; pct: number | null } | null {
  if (atual == null || novo == null) return null;
  return { valor: novo - atual, pct: atual ? ((novo - atual) / atual) * 100 : null };
}

// ---------------------------------------------------------------------
// Leitura de texto do PDF (bibliotecas gratuitas, no navegador). Só sugere; nada é gravado sem conferência.
// ---------------------------------------------------------------------
export interface Achado<T = string> { valor: T; pagina: number; trecho: string }
export interface DadosExtraidos {
  numero?: Achado; seguradora?: Achado; corretora?: Achado;
  vigenciaInicio?: Achado; vigenciaFim?: Achado; premio?: Achado<number>;
  placas: Achado[]; franquias: Achado<number>[]; valores: Achado<number>[];
  textoEncontrado: boolean;
}

const SEGURADORAS = ['Porto Seguro', 'Azul Seguros', 'Itaú Seguros', 'Allianz', 'Tokio Marine', 'HDI', 'Mapfre', 'Bradesco Seguros',
  'SulAmérica', 'Liberty', 'Yelum', 'Zurich', 'Sompo', 'Suhai', 'Mitsui', 'Generali', 'Sancor', 'Excelsior', 'Alfa Seguradora', 'Pottencial', 'Junto Seguros'];

function lerValor(t: string): number | null {
  const n = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function paraIso(d: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]);
  return dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12 ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
function trecho(texto: string, i: number, tam: number) {
  return texto.slice(Math.max(0, i - 30), Math.min(texto.length, i + tam + 40)).replace(/\s+/g, ' ').trim();
}

/** Procura número, seguradora, corretora, vigência, prêmio, placas e franquias no texto de cada página. */
export function extrairDadosApolice(paginas: string[]): DadosExtraidos {
  const r: DadosExtraidos = { placas: [], franquias: [], valores: [], textoEncontrado: paginas.some((p) => p.replace(/\s/g, '').length > 30) };
  const placasVistas = new Set<string>();
  paginas.forEach((bruto, idx) => {
    const pagina = idx + 1;
    const t = bruto.replace(/\s+/g, ' ');
    let m: RegExpExecArray | null;
    if (!r.numero) {
      const re = /ap[óo]lice\s*(?:n[º°o.]*|n[úu]mero)?\s*[:-]?\s*([A-Z0-9][A-Z0-9./-]{3,30}[A-Z0-9])\b/gi;
      while ((m = re.exec(t))) {
        if (/[0-9]/.test(m[1])) { r.numero = { valor: m[1].trim(), pagina, trecho: trecho(t, m.index, m[0].length) }; break; }
      }
    }
    if (!r.seguradora) {
      const rot = /seguradora\s*[:-]\s*([A-ZÀ-Ú][\wÀ-ú&. -]{2,60}?)(?:\s{2,}|\s+(?:CNPJ|C\.N\.P\.J|Corretor|Ap[óo]lice|Endere)|[,;]|$)/i.exec(t);
      if (rot) r.seguradora = { valor: rot[1].trim(), pagina, trecho: trecho(t, rot.index, rot[0].length) };
      else for (const nome of SEGURADORAS) {
        const i = t.toLowerCase().indexOf(nome.toLowerCase());
        if (i >= 0) { r.seguradora = { valor: nome, pagina, trecho: trecho(t, i, nome.length) }; break; }
      }
    }
    if (!r.corretora && (m = /corretor(?:a)?\s*(?:de seguros)?\s*[:-]\s*([A-ZÀ-Ú][\wÀ-ú&. -]{2,80}?)(?:\s{2,}|\s+(?:SUSEP|CNPJ|C\.N\.P\.J|Tel|Fone|E-?mail)|[,;]|$)/i.exec(t)))
      r.corretora = { valor: m[1].trim(), pagina, trecho: trecho(t, m.index, m[0].length) };
    if (!r.vigenciaInicio) {
      const v = /vig[êe]ncia.{0,60}?(\d{2}\/\d{2}\/\d{4}).{1,40}?(\d{2}\/\d{2}\/\d{4})/i.exec(t);
      if (v && paraIso(v[1]) && paraIso(v[2])) {
        r.vigenciaInicio = { valor: paraIso(v[1])!, pagina, trecho: trecho(t, v.index, v[0].length) };
        r.vigenciaFim = { valor: paraIso(v[2])!, pagina, trecho: trecho(t, v.index, v[0].length) };
      }
    }
    if (!r.premio && (m = /pr[êe]mio\s*(?:total|l[íi]quido\s*total|total\s*a\s*pagar)?[^0-9]{0,25}R?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/i.exec(t))) {
      const n = lerValor(m[1]);
      if (n != null) r.premio = { valor: n, pagina, trecho: trecho(t, m.index, m[0].length) };
    }
    const rePlaca = /\b([A-Z]{3})[\s-]?([0-9][A-Z0-9][0-9]{2})\b/g;
    while ((m = rePlaca.exec(t))) {
      const p = normalizarPlaca(m[1] + m[2]);
      if (!placasVistas.has(p)) { placasVistas.add(p); r.placas.push({ valor: p, pagina, trecho: trecho(t, m.index, m[0].length) }); }
    }
    const reFranquia = /franquia[^0-9]{0,40}R?\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/gi;
    while ((m = reFranquia.exec(t)) && r.franquias.length < 30) {
      const n = lerValor(m[1]);
      if (n != null) r.franquias.push({ valor: n, pagina, trecho: trecho(t, m.index, m[0].length) });
    }
    const reValor = /(?:valor segurado|import[âa]ncia segurada|LMI|limite m[áa]ximo)[^0-9]{0,40}R?\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/gi;
    while ((m = reValor.exec(t)) && r.valores.length < 30) {
      const n = lerValor(m[1]);
      if (n != null) r.valores.push({ valor: n, pagina, trecho: trecho(t, m.index, m[0].length) });
    }
  });
  return r;
}

/** Lê o texto de cada página do PDF no próprio navegador (pdf.js, gratuito). PDF escaneado (imagem) não tem texto. */
export async function lerTextoPdf(arquivo: Blob): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const doc = await tarefa.promise;
  const paginas: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const pg = await doc.getPage(i);
    const conteudo = await pg.getTextContent();
    paginas.push(conteudo.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join(''));
  }
  await tarefa.destroy();
  return paginas;
}
