// Fase 5 — números da gestão gerencial. O banco agrega (painel_gerencial); aqui só se combinam os grupos para a tela.
// Regra do escopo: quando faltar informação, o indicador é "indisponível" (null), nunca zero.
import { supabase } from './supabase';
import { hojeBrasilia } from './formatos';

export interface LinhaDespesa { mes: string; veiculo_id: string | null; categoria: string; valor: number; qtd: number }
export interface LinhaKm { mes: string; veiculo_id: string; km: number; leituras: number }
export interface LinhaConsumo { mes: string; veiculo_id: string; distancia: number; litros: number; intervalos: number }
export interface LinhaAbastecimento { mes: string; veiculo_id: string; litros: number; valor: number; qtd: number }
export interface PainelGerencial {
  de: string; ate: string;
  despesas: LinhaDespesa[]; km: LinhaKm[]; consumo: LinhaConsumo[]; abastecimentos: LinhaAbastecimento[];
  manutencoes: { concluidas: number; orcado: number; realizado: number; orcado_em_aberto: number };
  seguros: { premio_contratado: number; pago: number; a_pagar: number } | null;
}

export type ModoPeriodo = 'mes' | 'ano' | 'periodo';
export interface FiltroGerencial { modo: ModoPeriodo; mes: string; ano: string; de: string; ate: string; veiculo: string; categoria: string }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function filtroInicial(): FiltroGerencial {
  const hoje = hojeBrasilia();
  return { modo: 'mes', mes: hoje.slice(0, 7), ano: hoje.slice(0, 4), de: `${hoje.slice(0, 7)}-01`, ate: hoje, veiculo: '', categoria: '' };
}

function ultimoDia(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

export function nomeMes(mes: string, curto = false): string {
  const [a, m] = mes.split('-').map(Number);
  return curto ? `${MESES_CURTOS[m - 1]}/${String(a).slice(2)}` : `${MESES[m - 1]} de ${a}`;
}

/** Datas do filtro (o mês e o ano correntes vão só até hoje) */
export function periodoDoFiltro(f: FiltroGerencial): { de: string; ate: string; rotulo: string } {
  const hoje = hojeBrasilia();
  const ate = (d: string) => (d > hoje ? hoje : d);
  if (f.modo === 'mes') return { de: `${f.mes}-01`, ate: ate(ultimoDia(f.mes)), rotulo: nomeMes(f.mes).replace(/^\w/, (c) => c.toUpperCase()) };
  if (f.modo === 'ano') return { de: `${f.ano}-01-01`, ate: ate(`${f.ano}-12-31`), rotulo: `Ano de ${f.ano}` };
  const br = (d: string) => d.split('-').reverse().join('/');
  return { de: f.de, ate: f.ate, rotulo: `${br(f.de)} a ${br(f.ate)}` };
}

/** Meses (AAAA-MM) de um intervalo, inclusive */
export function mesesEntre(de: string, ate: string): string[] {
  const r: string[] = [];
  let [a, m] = de.slice(0, 7).split('-').map(Number);
  const [af, mf] = ate.slice(0, 7).split('-').map(Number);
  while (a < af || (a === af && m <= mf)) {
    r.push(`${a}-${String(m).padStart(2, '0')}`);
    m++; if (m > 12) { m = 1; a++; }
  }
  return r;
}

/** Janela para os gráficos de evolução: 12 meses terminando no fim do período (ou o próprio período, se maior) */
export function janelaEvolucao(de: string, ate: string): { de: string; ate: string } {
  const [a, m] = ate.slice(0, 7).split('-').map(Number);
  const ini = new Date(Date.UTC(a, m - 12, 1)).toISOString().slice(0, 10);
  return { de: ini < de ? ini : de, ate };
}

export async function carregarPainel(de: string, ate: string, veiculo?: string): Promise<PainelGerencial> {
  const { data, error } = await supabase.rpc('painel_gerencial', { p_de: de, p_ate: ate, p_veiculo_id: veiculo || null });
  if (error) throw error;
  const p = data as PainelGerencial;
  const num = <T extends object>(xs: T[], campos: (keyof T)[]) => xs.map((x) => {
    const y = { ...x };
    for (const c of campos) (y as Record<string, unknown>)[c as string] = Number(x[c]);
    return y;
  });
  return {
    ...p,
    despesas: num(p.despesas, ['valor', 'qtd']),
    km: num(p.km, ['km', 'leituras']),
    consumo: num(p.consumo, ['distancia', 'litros', 'intervalos']),
    abastecimentos: num(p.abastecimentos, ['litros', 'valor', 'qtd']),
    manutencoes: { concluidas: Number(p.manutencoes.concluidas), orcado: Number(p.manutencoes.orcado),
      realizado: Number(p.manutencoes.realizado), orcado_em_aberto: Number(p.manutencoes.orcado_em_aberto) },
    seguros: p.seguros ? { premio_contratado: Number(p.seguros.premio_contratado), pago: Number(p.seguros.pago), a_pagar: Number(p.seguros.a_pagar) } : null,
  };
}

// ---------------------------------------------------------------------------
// Agrupamentos (funções puras, testadas em gerencial.test.ts)
// ---------------------------------------------------------------------------
export const GRUPO_CATEGORIA: Record<string, 'combustivel' | 'preventiva' | 'corretiva' | 'pneus' | 'oleo' | 'seguros' | 'outras'> = {
  combustivel: 'combustivel', manutencao_preventiva: 'preventiva', manutencao_corretiva: 'corretiva',
  pneus: 'pneus', recapagem: 'pneus', borracharia: 'pneus', troca_oleo: 'oleo', filtros: 'oleo', seguros: 'seguros', outras: 'outras',
};

export function filtrarCategoria(d: LinhaDespesa[], categoria: string): LinhaDespesa[] {
  return categoria ? d.filter((x) => x.categoria === categoria) : d;
}

export function somar<T>(xs: T[], f: (x: T) => number): number {
  return xs.reduce((t, x) => t + f(x), 0);
}

export function somarPor<T>(xs: T[], chave: (x: T) => string, valor: (x: T) => number): Record<string, number> {
  const r: Record<string, number> = {};
  for (const x of xs) { const k = chave(x); r[k] = (r[k] ?? 0) + valor(x); }
  return r;
}

export interface Financeiro {
  combustivel: number; preventiva: number; corretiva: number; pneus: number; oleo: number; seguros: number; outras: number;
  total: number; custoMedioVeiculo: number | null; km: number | null; consumo: number | null; custoKm: number | null; litros: number;
}

/** Indicadores financeiros do período (km e consumo ficam null quando não há leituras suficientes) */
export function indicadoresFinanceiros(p: PainelGerencial, qtdVeiculos: number, categoria = ''): Financeiro {
  const d = filtrarCategoria(p.despesas, categoria);
  const porGrupo = somarPor(d, (x) => GRUPO_CATEGORIA[x.categoria] ?? 'outras', (x) => x.valor);
  const total = somar(d, (x) => x.valor);
  const km = p.km.length ? somar(p.km, (x) => x.km) : null;
  const dist = somar(p.consumo, (x) => x.distancia), litrosCons = somar(p.consumo, (x) => x.litros);
  return {
    combustivel: porGrupo.combustivel ?? 0, preventiva: porGrupo.preventiva ?? 0, corretiva: porGrupo.corretiva ?? 0,
    pneus: porGrupo.pneus ?? 0, oleo: porGrupo.oleo ?? 0, seguros: porGrupo.seguros ?? 0, outras: porGrupo.outras ?? 0,
    total,
    custoMedioVeiculo: qtdVeiculos > 0 ? total / qtdVeiculos : null,
    km: km && km > 0 ? km : null,
    consumo: dist > 0 && litrosCons > 0 ? dist / litrosCons : null,
    custoKm: km && km > 0 ? total / km : null,
    litros: somar(p.abastecimentos, (x) => x.litros),
  };
}

/** Total por mês, na ordem dos meses informados (meses sem lançamento = 0, porque o mês existe e não teve gasto) */
export function seriePorMes<T extends { mes: string }>(xs: T[], meses: string[], valor: (x: T) => number): number[] {
  const m = somarPor(xs, (x) => x.mes, valor);
  return meses.map((k) => m[k] ?? 0);
}

/** Consumo médio (km/L) por veículo; veículo sem intervalo completo fica de fora */
export function consumoPorVeiculo(c: LinhaConsumo[]): { veiculo_id: string; kml: number; distancia: number; litros: number }[] {
  const dist = somarPor(c, (x) => x.veiculo_id, (x) => x.distancia);
  const lit = somarPor(c, (x) => x.veiculo_id, (x) => x.litros);
  return Object.keys(dist).filter((id) => dist[id] > 0 && lit[id] > 0)
    .map((id) => ({ veiculo_id: id, kml: dist[id] / lit[id], distancia: dist[id], litros: lit[id] }))
    .sort((a, b) => b.kml - a.kml);
}

/** Custo por veículo com km e custo por km (despesas sem placa, como seguros da frota, não entram) */
export function custoPorVeiculo(p: PainelGerencial, categoria = '') {
  const d = filtrarCategoria(p.despesas, categoria).filter((x) => x.veiculo_id);
  const total = somarPor(d, (x) => x.veiculo_id!, (x) => x.valor);
  const km = somarPor(p.km, (x) => x.veiculo_id, (x) => x.km);
  const porCat: Record<string, Record<string, number>> = {};
  for (const x of d) {
    const g = GRUPO_CATEGORIA[x.categoria] ?? 'outras';
    porCat[x.veiculo_id!] ??= {};
    porCat[x.veiculo_id!][g] = (porCat[x.veiculo_id!][g] ?? 0) + x.valor;
  }
  return Object.keys({ ...total, ...km }).map((id) => ({
    veiculo_id: id, total: total[id] ?? 0, km: km[id] ?? null, custoKm: km[id] ? (total[id] ?? 0) / km[id] : null, grupos: porCat[id] ?? {},
  })).sort((a, b) => b.total - a.total);
}

/** Variação percentual; null quando não há base */
export function variacao(atual: number, anterior: number): number | null {
  return anterior > 0 ? ((atual - anterior) / anterior) * 100 : null;
}
