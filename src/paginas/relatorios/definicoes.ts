// Os 21 relatórios do escopo (seção 23). Cada um busca os dados na hora, respeitando os filtros e as permissões do banco.
import { supabase } from '../../lib/supabase';
import type { Perfil } from '../../lib/tipos';
import type { ColunaRel, Relatorio, SecaoRel } from '../../lib/relatorio';
import { exibirPlaca } from '../../lib/validacoes';
import { formatarDecimal, formatarMoeda, INDISPONIVEL } from '../../lib/formatos';
import {
  ANDAMENTO_CHECKLIST, CATEGORIAS_DESPESA, CATEGORIAS_MANUTENCAO, CATEGORIAS_OUTRAS, COMBUSTIVEIS, ORIGENS_MANUTENCAO, PRIORIDADES,
  SERVICOS_PNEU, SINAL_CHECKLIST, STATUS_MANUTENCAO, STATUS_PENDENCIA,
} from '../../lib/rotulos';
import { COBERTURAS, SITUACAO_COBERTURA, TEXTO_SINAL_SEGURO, TIPOS_SEGURO } from '../../lib/seguros';
import {
  carregarPainel, consumoPorVeiculo, custoPorVeiculo, filtrarCategoria, GRUPO_CATEGORIA, indicadoresFinanceiros, mesesEntre, nomeMes,
  somar, somarPor, type PainelGerencial,
} from '../../lib/gerencial';

export interface ContextoRel {
  de: string; ate: string; periodo: string; veiculo: string; categoria: string; filtros: string;
  placas: Record<string, { placa: string; marca: string; modelo: string; status: string }>;
}
export type FiltrosUsados = { periodo?: boolean; veiculo?: boolean; categoria?: boolean };
export interface DefRelatorio {
  id: string; nome: string; grupo: string; descricao: string; perfis: Perfil[]; filtros: FiltrosUsados;
  gerar: (c: ContextoRel) => Promise<Relatorio>;
}

const GESTAO: Perfil[] = ['administradora', 'gestor'];
const TODOS: Perfil[] = ['administradora', 'gestor', 'manutencao'];
const STATUS_VEICULO: Record<string, string> = { disponivel: 'Disponível', em_manutencao: 'Em manutenção', indisponivel: 'Indisponível', inativo: 'Inativo' };
const GRUPOS_FIN: [string, string][] = [['combustivel', 'Combustível'], ['preventiva', 'Preventiva'], ['corretiva', 'Corretiva'],
  ['pneus', 'Pneus'], ['oleo', 'Óleo e filtros'], ['seguros', 'Seguros'], ['outras', 'Outras']];

type Linha = Record<string, unknown>;
const t = (s: unknown) => (s == null ? null : String(s));
const n = (s: unknown) => (s == null || s === '' ? null : Number(s));

/** Busca todas as linhas, de 1.000 em 1.000 (limite da API) */
async function todos(consulta: (ini: number, fim: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<Linha[]> {
  const r: Linha[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await consulta(i * 1000, i * 1000 + 999);
    if (error) throw error;
    r.push(...((data ?? []) as Linha[]));
    if (!data || data.length < 1000) break;
  }
  return r;
}

function placaDe(c: ContextoRel, id: unknown) { return id ? exibirPlaca(c.placas[String(id)]?.placa ?? '') : 'Frota'; }
function base(c: ContextoRel, titulo: string, secoes: SecaoRel<Linha>[], extra: Partial<Relatorio> = {}): Relatorio {
  return { titulo, nomeArquivo: `${titulo}-${c.de}-a-${c.ate}`, periodo: c.periodo, filtros: c.filtros, secoes, ...extra };
}
const col = (titulo: string, valor: (l: Linha) => unknown, tipo?: ColunaRel<Linha>['tipo'], extra: Partial<ColunaRel<Linha>> = {}): ColunaRel<Linha> =>
  ({ titulo, valor: (l) => { const v = valor(l); return typeof v === 'number' || typeof v === 'string' ? v : v == null ? null : String(v); }, tipo, ...extra });

// ---------------------------------------------------------------------------
async function painel(c: ContextoRel): Promise<PainelGerencial> { return carregarPainel(c.de, c.ate, c.veiculo); }

function secaoPorPlaca(c: ContextoRel, p: PainelGerencial): SecaoRel<Linha> {
  const linhas = custoPorVeiculo(p, c.categoria).map((x) => ({ ...x, placa: placaDe(c, x.veiculo_id), modelo: c.placas[x.veiculo_id]?.modelo }) as Linha);
  const semPlaca = somar(filtrarCategoria(p.despesas, c.categoria).filter((x) => !x.veiculo_id), (x) => x.valor);
  if (semPlaca) linhas.push({ placa: 'Sem placa (seguros da frota)', total: semPlaca, grupos: { seguros: semPlaca }, km: null, custoKm: null });
  return {
    titulo: 'Custo acumulado por veículo', total: true, linhas, colunas: [
      col('Placa', (l) => l.placa), ...GRUPOS_FIN.map(([k, nm]) => col(nm, (l) => (l.grupos as Record<string, number>)[k] ?? 0, 'moeda')),
      col('Total', (l) => l.total, 'moeda'), col('Km rodados', (l) => l.km, 'km'), col('Custo por km', (l) => l.custoKm, 'moeda', { somar: false }),
    ],
  };
}

function secaoPorCategoria(c: ContextoRel, p: PainelGerencial): SecaoRel<Linha> {
  const d = filtrarCategoria(p.despesas, c.categoria);
  const tot = somar(d, (x) => x.valor);
  const v = somarPor(d, (x) => x.categoria, (x) => x.valor), q = somarPor(d, (x) => x.categoria, (x) => x.qtd);
  return {
    titulo: 'Despesas por categoria', total: true,
    linhas: Object.keys(CATEGORIAS_DESPESA).filter((k) => v[k]).map((k) => ({ nome: CATEGORIAS_DESPESA[k], qtd: q[k], valor: v[k], pct: tot ? (v[k] / tot) * 100 : 0 })),
    colunas: [col('Categoria', (l) => l.nome), col('Lançamentos', (l) => l.qtd, 'numero', { somar: true }), col('Valor', (l) => l.valor, 'moeda'), col('% do total', (l) => l.pct, 'pct')],
  };
}

function resumoFinanceiro(c: ContextoRel, p: PainelGerencial): [string, string][] {
  const f = indicadoresFinanceiros(p, c.veiculo ? 1 : Object.values(c.placas).filter((v) => v.status !== 'inativo').length, c.categoria);
  return [
    ['Custo total', formatarMoeda(f.total)], ['Combustíveis', formatarMoeda(f.combustivel)], ['Manutenção preventiva', formatarMoeda(f.preventiva)],
    ['Manutenção corretiva', formatarMoeda(f.corretiva)], ['Pneus', formatarMoeda(f.pneus)], ['Troca de óleo e filtros', formatarMoeda(f.oleo)],
    ['Seguros (parcelas pagas)', c.veiculo ? INDISPONIVEL : formatarMoeda(f.seguros)], ['Outras despesas', formatarMoeda(f.outras)],
    ['Custo médio por veículo', f.custoMedioVeiculo == null ? INDISPONIVEL : formatarMoeda(f.custoMedioVeiculo)],
    ['Km percorrida', f.km == null ? INDISPONIVEL : `${formatarDecimal(f.km, 0)} km`],
    ['Consumo médio', f.consumo == null ? INDISPONIVEL : `${formatarDecimal(f.consumo, 2)} km/L`],
    ['Custo por km', f.custoKm == null ? INDISPONIVEL : formatarMoeda(f.custoKm)],
  ];
}

const OBS_DESPESAS = 'Valores efetivos (pagos/realizados), sem duplicidade: troca de óleo e pneus ligados a uma manutenção são descontados dela; seguro entra só pelas parcelas pagas.';

// ---------------------------------------------------------------------------
async function manutencoesRel(c: ContextoRel, titulo: string, filtro: { tipo?: string; abertas?: boolean }): Promise<Relatorio> {
  const linhas = await todos((i, f) => {
    let q = supabase.from('manutencoes').select('numero, veiculo_id, data_identificacao, tipo, categoria, descricao_problema, origem, prioridade, status, data_prevista, data_realizacao, fornecedor, valor_orcado, valor_total_realizado')
      .order('data_identificacao', { ascending: false }).order('numero', { ascending: false });
    if (filtro.abertas) q = q.in('status', ['pendente', 'em_analise', 'programada', 'em_manutencao']);
    else q = q.gte('data_identificacao', c.de).lte('data_identificacao', c.ate);
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo);
    if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
    return q.range(i, f);
  });
  return base(c, titulo, [{
    total: true, linhas, colunas: [
      col('Nº', (l) => l.numero, 'numero', { somar: false }), col('Identificada em', (l) => l.data_identificacao, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)),
      col('Tipo', (l) => (l.tipo === 'preventiva' ? 'Preventiva' : 'Corretiva')), col('Categoria', (l) => CATEGORIAS_MANUTENCAO[String(l.categoria)]),
      col('Problema', (l) => l.descricao_problema), col('Origem', (l) => ORIGENS_MANUTENCAO[String(l.origem)] ?? l.origem),
      col('Prioridade', (l) => PRIORIDADES[String(l.prioridade)]), col('Status', (l) => STATUS_MANUTENCAO[String(l.status)]),
      col(filtro.abertas ? 'Prevista para' : 'Realizada em', (l) => (filtro.abertas ? l.data_prevista : l.data_realizacao), 'data'),
      col('Orçado', (l) => n(l.valor_orcado), 'moeda'), col('Realizado', (l) => n(l.valor_total_realizado), 'moeda'),
    ],
  }], filtro.abertas ? { periodo: 'Situação atual (todas em aberto)' } : {});
}

// ---------------------------------------------------------------------------
export const RELATORIOS: DefRelatorio[] = [
  {
    id: 'veiculos', nome: 'Cadastro de veículos', grupo: 'Cadastros', perfis: TODOS, filtros: { veiculo: true },
    descricao: 'Todos os veículos com dados, situação, km atual e exigência de checklist.',
    gerar: async (c) => {
      let q = supabase.from('veiculos').select('placa, marca, modelo, ano_fabricacao, ano_modelo, tipo_veiculo, combustivel, km_atual, capacidade_tanque_l, bau_refrigerado, sujeito_checklist, status').order('placa');
      if (c.veiculo) q = q.eq('id', c.veiculo);
      const { data, error } = await q; if (error) throw error;
      return base(c, 'Cadastro de veículos', [{ linhas: (data ?? []) as Linha[], colunas: [
        col('Placa', (l) => exibirPlaca(String(l.placa))), col('Marca / modelo', (l) => `${l.marca} ${l.modelo}`), col('Ano', (l) => [l.ano_fabricacao, l.ano_modelo].filter(Boolean).join('/')),
        col('Tipo', (l) => l.tipo_veiculo), col('Combustível', (l) => COMBUSTIVEIS[String(l.combustivel)]), col('Km atual', (l) => n(l.km_atual), 'km', { somar: false }),
        col('Tanque', (l) => n(l.capacidade_tanque_l), 'litros', { somar: false }), col('Baú refrigerado', (l) => (l.bau_refrigerado ? 'Sim' : 'Não')),
        col('Checklist semanal', (l) => (l.sujeito_checklist ? 'Sim' : 'Não')), col('Situação', (l) => STATUS_VEICULO[String(l.status)]),
      ] }], { periodo: 'Situação atual' });
    },
  },
  {
    id: 'motoristas', nome: 'Cadastro de motoristas', grupo: 'Cadastros', perfis: GESTAO, filtros: {},
    descricao: 'Motoristas com CNH, validade, veículo habitual e situação.',
    gerar: async (c) => {
      const { data, error } = await supabase.from('motoristas').select('nome_completo, telefone, cnh_numero, cnh_categoria, cnh_validade, veiculo_habitual_id, ativo').order('nome_completo');
      if (error) throw error;
      return base(c, 'Cadastro de motoristas', [{ linhas: (data ?? []) as Linha[], colunas: [
        col('Nome', (l) => l.nome_completo), col('Telefone', (l) => l.telefone), col('CNH', (l) => l.cnh_numero), col('Categoria', (l) => l.cnh_categoria),
        col('Validade da CNH', (l) => l.cnh_validade, 'data'), col('Veículo habitual', (l) => (l.veiculo_habitual_id ? placaDe(c, l.veiculo_habitual_id) : null)),
        col('Situação', (l) => (l.ativo ? 'Ativo' : 'Inativo')),
      ] }], { periodo: 'Situação atual', filtros: undefined });
    },
  },
  {
    id: 'despesas-veiculo', nome: 'Despesas por veículo', grupo: 'Custos', perfis: GESTAO, filtros: { periodo: true, veiculo: true, categoria: true },
    descricao: 'Custo acumulado de cada placa por tipo de despesa, km rodada e custo por km.',
    gerar: async (c) => { const p = await painel(c); return base(c, 'Despesas por veículo', [secaoPorPlaca(c, p)], { observacao: OBS_DESPESAS }); },
  },
  {
    id: 'despesas-categoria', nome: 'Despesas por categoria', grupo: 'Custos', perfis: GESTAO, filtros: { periodo: true, veiculo: true, categoria: true },
    descricao: 'Total de cada categoria, quantidade de lançamentos e participação no total.',
    gerar: async (c) => { const p = await painel(c); return base(c, 'Despesas por categoria', [secaoPorCategoria(c, p)], { observacao: OBS_DESPESAS }); },
  },
  {
    id: 'abastecimentos', nome: 'Abastecimentos', grupo: 'Custos', perfis: GESTAO, filtros: { periodo: true, veiculo: true },
    descricao: 'Todos os abastecimentos do período com litros, preço e origem.',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('abastecimentos').select('data, veiculo_id, km, combustivel, litros, valor_litro, valor_total, posto, tanque_cheio, origem, motoristas(nome_completo)')
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).order('data').order('km');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Abastecimentos', [{ total: true, linhas, colunas: [
        col('Data', (l) => l.data, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)), col('Motorista', (l) => (l.motoristas as { nome_completo: string } | null)?.nome_completo),
        col('Km', (l) => n(l.km), 'km', { somar: false }), col('Combustível', (l) => COMBUSTIVEIS[String(l.combustivel)]), col('Litros', (l) => n(l.litros), 'litros'),
        col('R$/litro', (l) => n(l.valor_litro), 'decimal', { casas: 3 }), col('Valor', (l) => n(l.valor_total), 'moeda'), col('Posto', (l) => l.posto),
        col('Tanque cheio', (l) => (l.tanque_cheio ? 'Sim' : 'Não')), col('Origem', (l) => (l.origem === 'link_motorista' ? 'Link do motorista' : 'Painel')),
      ] }]);
    },
  },
  {
    id: 'consumo', nome: 'Consumo médio', grupo: 'Custos', perfis: GESTAO, filtros: { periodo: true, veiculo: true },
    descricao: 'km/L de cada caminhão, de tanque cheio a tanque cheio, e intervalos acima da meta.',
    gerar: async (c) => {
      const p = await painel(c);
      const cons = consumoPorVeiculo(p.consumo).map((x) => ({ ...x, placa: placaDe(c, x.veiculo_id) }) as Linha);
      const intervalos = await todos((i, f) => {
        let q = supabase.from('vw_consumo_intervalos').select('veiculo_id, data_inicio, data_fim, distancia_km, litros, media_realizada_kml, media_esperada_kml, excedente_pct, custo_excedente, sinaleiro')
          .gte('data_fim', c.de).lte('data_fim', c.ate).order('data_fim');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Consumo médio', [
        { titulo: 'Média por veículo', linhas: cons, vazio: 'Indisponível: é preciso ter dois abastecimentos de tanque cheio na mesma placa.', colunas: [
          col('Placa', (l) => l.placa), col('Km (tanque cheio a cheio)', (l) => l.distancia, 'km'), col('Litros', (l) => l.litros, 'litros'), col('Média', (l) => l.kml, 'decimal'),
        ] },
        { titulo: 'Intervalos de tanque cheio', linhas: intervalos, total: true, colunas: [
          col('Placa', (l) => placaDe(c, l.veiculo_id)), col('De', (l) => l.data_inicio, 'data'), col('Até', (l) => l.data_fim, 'data'),
          col('Km', (l) => n(l.distancia_km), 'km'), col('Litros', (l) => n(l.litros), 'litros'), col('Média km/L', (l) => n(l.media_realizada_kml), 'decimal'),
          col('Meta km/L', (l) => n(l.media_esperada_kml), 'decimal'), col('Excedente', (l) => n(l.excedente_pct), 'pct'),
          col('Custo do excedente', (l) => n(l.custo_excedente), 'moeda'),
        ] },
      ], { observacao: 'Média = km rodados entre dois tanques cheios ÷ litros abastecidos no intervalo. Intervalos sem km válida ficam fora da média.' });
    },
  },
  {
    id: 'oleo-historico', nome: 'Histórico de troca de óleo', grupo: 'Manutenção', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Trocas realizadas com filtros, valores e próxima troca prevista.',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('trocas_oleo').select('data, veiculo_id, km, tipo_oleo, quantidade_l, filtro_oleo, filtro_combustivel, filtro_ar, fornecedor, valor_total, proxima_km, proxima_data')
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).order('data');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Histórico de troca de óleo', [{ total: true, linhas, colunas: [
        col('Data', (l) => l.data, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)), col('Km', (l) => n(l.km), 'km', { somar: false }), col('Óleo', (l) => l.tipo_oleo),
        col('Litros', (l) => n(l.quantidade_l), 'litros'),
        col('Filtros', (l) => [l.filtro_oleo && 'óleo', l.filtro_combustivel && 'combustível', l.filtro_ar && 'ar'].filter(Boolean).join(', ') || '—'),
        col('Fornecedor', (l) => l.fornecedor), col('Valor', (l) => n(l.valor_total), 'moeda'),
        col('Próxima (km)', (l) => n(l.proxima_km), 'km', { somar: false }), col('Próxima (data)', (l) => l.proxima_data, 'data'),
      ] }]);
    },
  },
  {
    id: 'oleo-situacao', nome: 'Trocas de óleo próximas e vencidas', grupo: 'Manutenção', perfis: TODOS, filtros: { veiculo: true },
    descricao: 'Situação de cada veículo: quanto falta (km e dias) para a próxima troca.',
    gerar: async (c) => {
      let q = supabase.from('vw_oleo_situacao').select('veiculo_id, placa, ultima_data, ultima_km, proxima_km, proxima_data, km_restante, dias_restantes, sinaleiro')
        .in('sinaleiro', ['vermelho', 'amarelo']).order('sinaleiro', { ascending: false }).order('km_restante');
      if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
      const { data, error } = await q; if (error) throw error;
      return base(c, 'Trocas de óleo próximas e vencidas', [{ linhas: (data ?? []) as Linha[], vazio: 'Nenhuma troca de óleo vencida ou próxima.', colunas: [
        col('Situação', (l) => (l.sinaleiro === 'vermelho' ? 'Vencida' : 'Próxima')), col('Placa', (l) => exibirPlaca(String(l.placa))),
        col('Última troca', (l) => l.ultima_data, 'data'), col('Km da última', (l) => n(l.ultima_km), 'km', { somar: false }),
        col('Próxima (km)', (l) => n(l.proxima_km), 'km', { somar: false }), col('Km restante', (l) => n(l.km_restante), 'km', { somar: false }),
        col('Próxima (data)', (l) => l.proxima_data, 'data'), col('Dias restantes', (l) => n(l.dias_restantes), 'numero'),
      ] }], { periodo: 'Situação atual' });
    },
  },
  {
    id: 'pneus', nome: 'Histórico de pneus', grupo: 'Manutenção', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Compras, recapagens, rodízios, consertos e demais serviços de pneus.',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('servicos_pneus').select('data, veiculo_id, km, tipo_servico, marca, medida, numero_fogo, quantidade, posicao, fornecedor, valor_total')
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).order('data');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Histórico de pneus', [{ total: true, linhas, colunas: [
        col('Data', (l) => l.data, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)), col('Km', (l) => n(l.km), 'km', { somar: false }),
        col('Serviço', (l) => SERVICOS_PNEU[String(l.tipo_servico)] ?? l.tipo_servico), col('Marca / medida', (l) => [l.marca, l.medida].filter(Boolean).join(' ') || null),
        col('Nº de fogo', (l) => l.numero_fogo), col('Qtd.', (l) => n(l.quantidade), 'numero', { somar: true }), col('Posição', (l) => l.posicao),
        col('Fornecedor', (l) => l.fornecedor), col('Valor', (l) => n(l.valor_total), 'moeda'),
      ] }]);
    },
  },
  { id: 'manutencoes', nome: 'Histórico de manutenção', grupo: 'Manutenção', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Todas as manutenções identificadas no período, com status, orçado e realizado.', gerar: (c) => manutencoesRel(c, 'Histórico de manutenção', {}) },
  { id: 'preventivas', nome: 'Manutenções preventivas', grupo: 'Manutenção', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Só as preventivas do período.', gerar: (c) => manutencoesRel(c, 'Manutenções preventivas', { tipo: 'preventiva' }) },
  { id: 'corretivas', nome: 'Manutenções corretivas', grupo: 'Manutenção', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Só as corretivas do período.', gerar: (c) => manutencoesRel(c, 'Manutenções corretivas', { tipo: 'corretiva' }) },
  { id: 'pendentes', nome: 'Manutenções pendentes', grupo: 'Manutenção', perfis: TODOS, filtros: { veiculo: true },
    descricao: 'Pendentes, em análise, programadas ou na oficina (situação atual).', gerar: (c) => manutencoesRel(c, 'Manutenções pendentes', { abertas: true }) },
  {
    id: 'checklists', nome: 'Checklists semanais', grupo: 'Checklist', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Checklists enviados com resultado e andamento (Em análise, Programado, Realizado).',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('checklists').select('numero, data, veiculo_id, km, nao_conformes, criticos, fotos, andamento, motoristas(nome_completo)')
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).order('data').order('numero');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Checklists semanais', [{ linhas, colunas: [
        col('Nº', (l) => l.numero, 'numero'), col('Data', (l) => l.data, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)),
        col('Motorista', (l) => (l.motoristas as { nome_completo: string } | null)?.nome_completo), col('Km', (l) => n(l.km), 'km', { somar: false }),
        col('Resultado', (l) => (Number(l.criticos) > 0 ? 'Item crítico' : Number(l.nao_conformes) > 0 ? 'Não conforme' : 'Sem problemas')),
        col('Não conformes', (l) => n(l.nao_conformes), 'numero', { somar: true }), col('Críticos', (l) => n(l.criticos), 'numero', { somar: true }),
        col('Fotos', (l) => (l.fotos as unknown[]).length, 'numero'), col('Andamento', (l) => ANDAMENTO_CHECKLIST[String(l.andamento)]),
      ], total: true }]);
    },
  },
  {
    id: 'checklists-nao-realizados', nome: 'Checklists não realizados', grupo: 'Checklist', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Semanas (segunda a domingo) em que a placa não enviou checklist nem teve dispensa.',
    gerar: async (c) => {
      const semanas: string[] = [];
      const d = new Date(`${c.de}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      while (d.toISOString().slice(0, 10) <= c.ate && semanas.length < 160) { semanas.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 7); }
      const res = await Promise.all(semanas.map((s) => supabase.rpc('checklist_semana', { p_semana: s })));
      const linhas: Linha[] = [];
      res.forEach((r, i) => {
        if (r.error) throw r.error;
        for (const l of (r.data ?? []) as Linha[]) {
          if ((l.sinaleiro === 'cinza' || l.sinaleiro === 'dispensado') && (!c.veiculo || l.veiculo_id === c.veiculo)) linhas.push({ ...l, semana: semanas[i] });
        }
      });
      return base(c, 'Checklists não realizados', [{ linhas, vazio: 'Todas as placas enviaram checklist nas semanas do período.', colunas: [
        col('Semana de', (l) => l.semana, 'data'), col('Placa', (l) => exibirPlaca(String(l.placa))), col('Modelo', (l) => l.modelo),
        col('Situação', (l) => SINAL_CHECKLIST[String(l.sinaleiro)]), col('Justificativa da dispensa', (l) => l.justificativa),
      ] }], { observacao: 'O controle começa na semana do primeiro checklist enviado no sistema e vale para placas ativas marcadas como sujeitas a checklist.' });
    },
  },
  {
    id: 'nao-conformidades', nome: 'Não conformidades', grupo: 'Checklist', perfis: TODOS, filtros: { periodo: true, veiculo: true },
    descricao: 'Pendências geradas pelos checklists (itens não conformes) com status e tratamento.',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('pendencias').select('numero, veiculo_id, item_descricao, critico, prioridade, status, primeira_ocorrencia, ultima_ocorrencia, ocorrencias, ultima_descricao, resolucao, manutencoes(numero)')
          .gte('ultima_ocorrencia', c.de).lte('primeira_ocorrencia', c.ate).order('primeira_ocorrencia');
        if (c.veiculo) q = q.eq('veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      return base(c, 'Não conformidades', [{ linhas, colunas: [
        col('Nº', (l) => l.numero, 'numero'), col('Placa', (l) => placaDe(c, l.veiculo_id)), col('Item', (l) => `${l.item_descricao}${l.critico ? ' (crítico)' : ''}`),
        col('Prioridade', (l) => PRIORIDADES[String(l.prioridade)]), col('Status', (l) => STATUS_PENDENCIA[String(l.status)]),
        col('1ª ocorrência', (l) => l.primeira_ocorrencia, 'data'), col('Última', (l) => l.ultima_ocorrencia, 'data'), col('Ocorrências', (l) => n(l.ocorrencias), 'numero'),
        col('Descrição', (l) => l.ultima_descricao), col('Manutenção', (l) => (l.manutencoes as { numero: number } | null)?.numero ?? null, 'numero'),
        col('Resolução', (l) => l.resolucao),
      ] }]);
    },
  },
  {
    id: 'seguros-vigentes', nome: 'Seguros vigentes', grupo: 'Seguros', perfis: GESTAO, filtros: {},
    descricao: 'Apólices vigentes com vigência, prêmio, parcelas pagas e situação.',
    gerar: async (c) => {
      const { data, error } = await supabase.from('vw_apolices_situacao').select('numero, tipo, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total, total_pago, veiculos, dias_restantes, sinaleiro')
        .eq('status', 'vigente').order('vigencia_fim');
      if (error) throw error;
      return base(c, 'Seguros vigentes', [{ total: true, linhas: (data ?? []) as Linha[], vazio: 'Nenhuma apólice vigente.', colunas: [
        col('Apólice', (l) => l.numero), col('Tipo', (l) => TIPOS_SEGURO[String(l.tipo)]), col('Seguradora', (l) => l.seguradora), col('Corretora', (l) => l.corretora),
        col('Início', (l) => l.vigencia_inicio, 'data'), col('Término', (l) => l.vigencia_fim, 'data'), col('Veículos', (l) => n(l.veiculos), 'numero'),
        col('Prêmio contratado', (l) => n(l.premio_total), 'moeda'), col('Parcelas pagas', (l) => n(l.total_pago), 'moeda'),
        col('Dias restantes', (l) => n(l.dias_restantes), 'numero'), col('Situação', (l) => TEXTO_SINAL_SEGURO[String(l.sinaleiro)] ?? l.sinaleiro),
      ] }], { periodo: 'Situação atual', observacao: 'Prêmio contratado é referência; nas despesas entram só as parcelas pagas.' });
    },
  },
  {
    id: 'seguros-vencimento', nome: 'Seguros próximos do vencimento', grupo: 'Seguros', perfis: GESTAO, filtros: {},
    descricao: 'Apólices vigentes em amarelo, laranja ou vermelho no sinaleiro de vencimento.',
    gerar: async (c) => {
      const { data, error } = await supabase.from('vw_apolices_situacao').select('numero, seguradora, corretora, vigencia_fim, dias_restantes, veiculos, sinaleiro, propostas_em_analise')
        .eq('status', 'vigente').in('sinaleiro', ['amarelo', 'laranja', 'vermelho']).order('vigencia_fim');
      if (error) throw error;
      return base(c, 'Seguros próximos do vencimento', [{ linhas: (data ?? []) as Linha[], vazio: 'Nenhum seguro próximo do vencimento.', colunas: [
        col('Situação', (l) => TEXTO_SINAL_SEGURO[String(l.sinaleiro)] ?? l.sinaleiro), col('Apólice', (l) => l.numero), col('Seguradora', (l) => l.seguradora),
        col('Corretora', (l) => l.corretora), col('Término', (l) => l.vigencia_fim, 'data'), col('Dias restantes', (l) => n(l.dias_restantes), 'numero'),
        col('Veículos', (l) => n(l.veiculos), 'numero'), col('Propostas em análise', (l) => n(l.propostas_em_analise), 'numero'),
      ] }], { periodo: 'Situação atual' });
    },
  },
  {
    id: 'coberturas', nome: 'Coberturas e franquias', grupo: 'Seguros', perfis: GESTAO, filtros: { veiculo: true },
    descricao: 'Cobertura por veículo nas apólices vigentes: contratada, não contratada ou não informada, com limite e franquia.',
    gerar: async (c) => {
      const linhas = await todos((i, f) => {
        let q = supabase.from('apolice_coberturas').select('cobertura, descricao, situacao, limite, franquia, apolice_veiculos!inner(veiculo_id, ativo, apolices!inner(numero, seguradora, status))')
          .eq('ativo', true).eq('apolice_veiculos.ativo', true).eq('apolice_veiculos.apolices.status', 'vigente').order('cobertura');
        if (c.veiculo) q = q.eq('apolice_veiculos.veiculo_id', c.veiculo);
        return q.range(i, f);
      });
      type AV = { veiculo_id: string; apolices: { numero: string; seguradora: string } };
      linhas.sort((a, b) => placaDe(c, (a.apolice_veiculos as AV).veiculo_id).localeCompare(placaDe(c, (b.apolice_veiculos as AV).veiculo_id)));
      return base(c, 'Coberturas e franquias', [{ linhas, vazio: 'Nenhuma cobertura em apólice vigente.', colunas: [
        col('Placa', (l) => placaDe(c, (l.apolice_veiculos as AV).veiculo_id)), col('Apólice', (l) => `${(l.apolice_veiculos as AV).apolices.seguradora} · ${(l.apolice_veiculos as AV).apolices.numero}`),
        col('Cobertura', (l) => (l.cobertura === 'outra' ? l.descricao : COBERTURAS[String(l.cobertura)] ?? l.cobertura)),
        col('Situação', (l) => SITUACAO_COBERTURA[String(l.situacao)]), col('Limite', (l) => n(l.limite), 'moeda', { somar: false }),
        col('Franquia', (l) => n(l.franquia), 'moeda', { somar: false }),
      ] }], { periodo: 'Situação atual', observacao: '"Não informada" significa que a apólice não mostrou essa cobertura: não presumimos que esteja contratada nem excluída.' });
    },
  },
  {
    id: 'propostas', nome: 'Comparação de propostas de seguros', grupo: 'Seguros', perfis: GESTAO, filtros: {},
    descricao: 'Propostas de renovação com prêmio e vigência ao lado da apólice atual. O detalhe por cobertura fica em Seguros → Comparar.',
    gerar: async (c) => {
      const { data, error } = await supabase.from('propostas_seguro').select('seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total, parcelas, status, criado_em, apolices!apolice_id(numero, seguradora, premio_total, vigencia_fim)')
        .order('criado_em', { ascending: false });
      if (error) throw error;
      type Ap = { numero: string; seguradora: string; premio_total: number; vigencia_fim: string } | null;
      const st: Record<string, string> = { em_analise: 'Em análise', aceita: 'Aceita', recusada: 'Recusada' };
      return base(c, 'Comparação de propostas de seguros', [{ linhas: (data ?? []) as Linha[], vazio: 'Nenhuma proposta cadastrada.', colunas: [
        col('Apólice atual', (l) => { const a = l.apolices as Ap; return a ? `${a.seguradora} · ${a.numero}` : null; }),
        col('Prêmio atual', (l) => n((l.apolices as Ap)?.premio_total), 'moeda', { somar: false }), col('Término atual', (l) => (l.apolices as Ap)?.vigencia_fim, 'data'),
        col('Proposta', (l) => l.seguradora), col('Corretora', (l) => l.corretora), col('Vigência proposta', (l) => [l.vigencia_inicio, l.vigencia_fim].filter(Boolean).map((x) => String(x).split('-').reverse().join('/')).join(' a ') || null),
        col('Prêmio proposto', (l) => n(l.premio_total), 'moeda', { somar: false }),
        col('Variação do prêmio', (l) => { const a = n((l.apolices as Ap)?.premio_total), p = n(l.premio_total); return a && p ? ((p - a) / a) * 100 : null; }, 'pct'),
        col('Parcelas', (l) => n(l.parcelas), 'numero'), col('Status', (l) => st[String(l.status)] ?? l.status),
      ] }], { periodo: 'Situação atual', observacao: 'A comparação cobertura por cobertura (mantidas, ampliadas, reduzidas, excluídas, não confirmadas) está em Seguros → apólice → Comparar.' });
    },
  },
  {
    id: 'mensal', nome: 'Relatório mensal consolidado da frota', grupo: 'Gestão', perfis: GESTAO, filtros: { periodo: true, veiculo: true },
    descricao: 'Resumo do período: custos por categoria e por placa, km, consumo, manutenções, checklists e outras despesas.',
    gerar: async (c) => {
      const p = await painel(c);
      const meses = mesesEntre(c.de, c.ate);
      const [man, ck, out] = await Promise.all([
        (c.veiculo ? supabase.from('manutencoes').select('status, tipo').eq('veiculo_id', c.veiculo) : supabase.from('manutencoes').select('status, tipo'))
          .gte('data_identificacao', c.de).lte('data_identificacao', c.ate).range(0, 9999),
        (c.veiculo ? supabase.from('checklists').select('nao_conformes, criticos').eq('veiculo_id', c.veiculo) : supabase.from('checklists').select('nao_conformes, criticos'))
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).range(0, 9999),
        (c.veiculo ? supabase.from('outras_despesas').select('data, veiculo_id, categoria, descricao, valor').eq('veiculo_id', c.veiculo) : supabase.from('outras_despesas').select('data, veiculo_id, categoria, descricao, valor'))
          .eq('cancelado', false).gte('data', c.de).lte('data', c.ate).order('data').range(0, 9999),
      ]);
      for (const r of [man, ck, out]) if (r.error) throw r.error;
      const ms = (man.data ?? []) as Linha[], cs = (ck.data ?? []) as Linha[];
      const porMes = meses.map((m) => {
        const d = filtrarCategoria(p.despesas, c.categoria).filter((x) => x.mes === m);
        const g = somarPor(d, (x) => GRUPO_CATEGORIA[x.categoria] ?? 'outras', (x) => x.valor);
        return { mes: nomeMes(m, true), ...g, total: somar(d, (x) => x.valor) } as Linha;
      });
      return base(c, 'Relatório mensal consolidado da frota', [
        ...(meses.length > 1 ? [{ titulo: 'Despesas por mês', total: true, linhas: porMes, colunas: [col('Mês', (l: Linha) => l.mes),
          ...GRUPOS_FIN.map(([k, nm]) => col(nm, (l) => (l[k] as number) ?? 0, 'moeda')), col('Total', (l) => l.total, 'moeda')] }] : []),
        secaoPorCategoria(c, p),
        secaoPorPlaca(c, p),
        { titulo: 'Operação no período', linhas: [
          { k: 'Manutenções identificadas', v: ms.length }, { k: 'Preventivas', v: ms.filter((x) => x.tipo === 'preventiva').length },
          { k: 'Corretivas', v: ms.filter((x) => x.tipo === 'corretiva').length }, { k: 'Manutenções concluídas', v: ms.filter((x) => x.status === 'concluida').length },
          { k: 'Manutenção: valor orçado (concluídas)', v: formatarMoeda(p.manutencoes.orcado) }, { k: 'Manutenção: valor realizado', v: formatarMoeda(p.manutencoes.realizado) },
          { k: 'Checklists enviados', v: cs.length }, { k: 'Checklists com não conformidade', v: cs.filter((x) => Number(x.nao_conformes) > 0).length },
          { k: 'Checklists com item crítico', v: cs.filter((x) => Number(x.criticos) > 0).length },
          ...(p.seguros ? [{ k: 'Seguros: prêmio contratado (apólices iniciadas)', v: formatarMoeda(p.seguros.premio_contratado) },
            { k: 'Seguros: parcelas pagas', v: formatarMoeda(p.seguros.pago) }, { k: 'Seguros: parcelas a pagar (vigentes)', v: formatarMoeda(p.seguros.a_pagar) }] : []),
        ], colunas: [col('Indicador', (l) => l.k), col('Valor', (l) => t(l.v))] },
        { titulo: 'Outras despesas', total: true, linhas: (out.data ?? []) as Linha[], vazio: 'Nenhuma outra despesa no período.', colunas: [
          col('Data', (l) => l.data, 'data'), col('Placa', (l) => placaDe(c, l.veiculo_id)), col('Categoria', (l) => CATEGORIAS_OUTRAS[String(l.categoria)] ?? l.categoria),
          col('Descrição', (l) => l.descricao), col('Valor', (l) => n(l.valor), 'moeda')] },
      ], { resumo: resumoFinanceiro(c, p), observacao: OBS_DESPESAS });
    },
  },
];
