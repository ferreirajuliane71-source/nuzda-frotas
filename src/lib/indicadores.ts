// Indicadores do mês para a visão geral e o Veículo 360 (gestão).
// Tudo é calculado a partir das views e funções do banco; nada é inventado:
// quando falta dado, o valor fica null e a tela mostra "Indisponível".
import { supabase } from './supabase';
import { hojeBrasilia } from './formatos';

export interface VeiculoResumo { id: string; placa: string; marca: string; modelo: string; status: string; km_atual: number; motorista_habitual_id: string | null }
export interface DespesaMes { origem: string; origem_id: string; veiculo_id: string | null; data: string; categoria: string; valor: number; descricao: string | null }
export interface IntervaloConsumo { veiculo_id: string; data_inicio: string; data_fim: string; distancia_km: number | null; litros: number;
  media_realizada_kml: number | null; media_esperada_kml: number | null; excedente_pct: number | null; custo_excedente: number | null; sinaleiro: string }
export interface ChecklistSemana { veiculo_id: string; placa: string; checklists: number; ultima_data: string | null; criticos: number;
  nao_conformes: number; pendencias_abertas: number; sinaleiro: string }

export interface DadosMes {
  de: string; ate: string; hoje: string;
  veiculos: VeiculoResumo[];
  despesas: DespesaMes[];
  despesasAnterior: number;
  litros: number; combustivel: number; qtdAbastecimentos: number;
  intervalos: IntervaloConsumo[];
  km: Record<string, number | null>;
  checklist: ChecklistSemana[];
}

/** Grupos da rosca de composição (categorias de despesa do banco) */
export const GRUPOS_DESPESA: { nome: string; cor: string; categorias: string[] }[] = [
  { nome: 'Combustível', cor: '#3d8bf0', categorias: ['combustivel'] },
  { nome: 'Manutenção', cor: '#f59e0b', categorias: ['manutencao_preventiva', 'manutencao_corretiva'] },
  { nome: 'Pneus', cor: '#a78bfa', categorias: ['pneus', 'recapagem', 'borracharia'] },
  { nome: 'Óleo e filtros', cor: '#34d399', categorias: ['troca_oleo', 'filtros'] },
  { nome: 'Seguros', cor: '#c084fc', categorias: ['seguros'] },
  { nome: 'Outras', cor: '#94a3b8', categorias: ['outras'] },
];

function menosUmMes(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1, 0)).getUTCDate();
  const ref = new Date(Date.UTC(a, m - 2, Math.min(d, ultimo)));
  return ref.toISOString().slice(0, 10);
}

/** Mês corrente até hoje (Brasília) */
export function periodoMes(): { de: string; ate: string } {
  const hoje = hojeBrasilia();
  return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
}

export async function carregarMes(): Promise<DadosMes> {
  const { de, ate } = periodoMes();
  const deAnt = menosUmMes(de), ateAnt = menosUmMes(ate);
  const [v, d, dAnt, ab, it, ck] = await Promise.all([
    supabase.from('veiculos').select('id, placa, marca, modelo, status, km_atual, motorista_habitual_id').neq('status', 'inativo').order('placa'),
    supabase.from('vw_despesas').select('origem, origem_id, veiculo_id, data, categoria, valor, descricao').gte('data', de).lte('data', ate).range(0, 9999),
    supabase.from('vw_despesas').select('valor').gte('data', deAnt).lte('data', ateAnt).range(0, 9999),
    supabase.from('abastecimentos').select('litros, valor_total').eq('cancelado', false).gte('data', de).lte('data', ate).range(0, 9999),
    supabase.from('vw_consumo_intervalos')
      .select('veiculo_id, data_inicio, data_fim, distancia_km, litros, media_realizada_kml, media_esperada_kml, excedente_pct, custo_excedente, sinaleiro')
      .gte('data_fim', de).lte('data_fim', ate).range(0, 9999),
    supabase.rpc('checklist_semana', {}),
  ]);
  for (const r of [v, d, dAnt, ab, it, ck]) if (r.error) throw r.error;
  const veiculos = (v.data ?? []) as VeiculoResumo[];
  const kms = await Promise.all(veiculos.map((x) => supabase.rpc('km_percorrido', { p_veiculo_id: x.id, p_inicio: de, p_fim: ate })));
  const km: Record<string, number | null> = {};
  veiculos.forEach((x, i) => {
    const linha = (kms[i].data as { km: number | null; leituras: number }[] | null)?.[0];
    km[x.id] = kms[i].error || !linha || linha.km == null ? null : Number(linha.km);
  });
  const abast = (ab.data ?? []) as { litros: number; valor_total: number }[];
  return {
    de, ate, hoje: ate, veiculos,
    despesas: ((d.data ?? []) as DespesaMes[]).map((x) => ({ ...x, valor: Number(x.valor) })),
    despesasAnterior: ((dAnt.data ?? []) as { valor: number }[]).reduce((t, x) => t + Number(x.valor), 0),
    litros: abast.reduce((t, x) => t + Number(x.litros), 0),
    combustivel: abast.reduce((t, x) => t + Number(x.valor_total), 0),
    qtdAbastecimentos: abast.length,
    intervalos: (it.data ?? []) as IntervaloConsumo[],
    km,
    checklist: (ck.data ?? []) as ChecklistSemana[],
  };
}

/** Consumo médio (km/L) de um conjunto de intervalos válidos */
export function consumoMedio(intervalos: IntervaloConsumo[]): number | null {
  const ok = intervalos.filter((i) => (i.distancia_km ?? 0) > 0 && Number(i.litros) > 0);
  const litros = ok.reduce((t, i) => t + Number(i.litros), 0);
  return litros > 0 ? ok.reduce((t, i) => t + Number(i.distancia_km), 0) / litros : null;
}

/** Soma de km conhecida (ignora veículos sem leitura suficiente) */
export function somaKm(km: Record<string, number | null>, ids?: string[]): number | null {
  const valores = (ids ?? Object.keys(km)).map((id) => km[id]).filter((x): x is number => x != null);
  return valores.length ? valores.reduce((t, x) => t + x, 0) : null;
}

/** Dias do período (AAAA-MM-DD) */
export function diasDoPeriodo(de: string, ate: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${de}T12:00:00Z`), fim = new Date(`${ate}T12:00:00Z`);
  while (d <= fim) { dias.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return dias;
}
