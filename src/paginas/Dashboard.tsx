import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { Aviso, Carregando } from '../componentes/ui';
import { GraficoBarras, GraficoDiario, Kpi, LinhaRanking, Painel, Rosca } from '../componentes/painel';
import { FiltroGerencial } from '../componentes/FiltroGerencial';
import { formatarDecimal, formatarMoeda, INDISPONIVEL } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { useVeiculosOpcoes, type OpcaoVeiculo } from '../lib/opcoes';
import { CATEGORIAS_DESPESA } from '../lib/rotulos';
import { diasDoPeriodo, GRUPOS_DESPESA } from '../lib/indicadores';
import {
  carregarPainel, consumoPorVeiculo, custoPorVeiculo, filtrarCategoria, filtroInicial, GRUPO_CATEGORIA, indicadoresFinanceiros, janelaEvolucao,
  mesesEntre, nomeMes, periodoDoFiltro, seriePorMes, somarPor, variacao, type FiltroGerencial as FiltroGerencialTipo, type PainelGerencial,
} from '../lib/gerencial';
import { IndicadorCapacidade, type UsoArmazenamento } from './Configuracoes';
import { buscarAlertas, type Alerta } from './Alertas';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

interface ResumoManutencao { oleo: number; manut: number; pendencias: number; enviados: number; total: number }
type FiltroGerencialT = FiltroGerencialTipo;

export function Dashboard() {
  const { pode, suporte, usuario } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [manut, setManut] = useState<ResumoManutencao | null>(null);
  const [alertas, setAlertas] = useState<Alerta[] | null>(null);
  const [uso, setUso] = useState<UsoArmazenamento | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    (async () => {
      try {
        buscarAlertas(gestao, suporte).then(setAlertas).catch(() => setAlertas([]));
        const [o, m, p, ck] = await Promise.all([
          supabase.from('vw_oleo_situacao').select('veiculo_id', { count: 'exact', head: true }).in('sinaleiro', ['vermelho', 'amarelo']),
          supabase.from('manutencoes').select('id', { count: 'exact', head: true }).in('status', ['pendente', 'em_analise', 'programada', 'em_manutencao']),
          supabase.from('pendencias').select('id', { count: 'exact', head: true }).in('status', ['aguardando_analise', 'em_analise', 'em_manutencao']),
          supabase.rpc('checklist_semana', {}),
        ]);
        const semana = (ck.data ?? []) as { sinaleiro: string }[];
        setManut({ oleo: o.count ?? 0, manut: m.count ?? 0, pendencias: p.count ?? 0,
          enviados: semana.filter((x) => x.sinaleiro !== 'cinza').length, total: semana.length });
        if (suporte) {
          const u = await supabase.rpc('uso_armazenamento');
          if (!u.error && u.data?.[0]) setUso(u.data[0] as UsoArmazenamento);
        }
      } catch (e) { setErro(mensagemErro(e)); }
    })();
  }, [gestao, suporte]);

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const [, mm, dd] = hoje.split('-').map(Number);
  const pronto = gestao || !!manut;

  return (
    <>
      <div className="mb-5">
        <div className="eyebrow">Panorama da frota</div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">Olá, {usuario?.nome.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-slate-500">{gestao ? 'Painel gerencial calculado a partir dos lançamentos do sistema' : `Mês de ${MESES[mm - 1]} até hoje (01 a ${String(dd).padStart(2, '0')})`}</p>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!pronto && !erro && <Carregando />}
      {gestao && <PainelGestao alertas={alertas} />}
      {!gestao && manut && <PainelManutencao manut={manut} alertas={alertas} />}
      {uso && (
        <section className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold tracking-wide text-slate-900 uppercase"><Database className="h-4 w-4 text-slate-500" />Capacidade do plano</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <IndicadorCapacidade titulo="Banco de dados" usado={uso.banco_bytes} limite={uso.banco_limite_bytes} />
            <IndicadorCapacidade titulo="Arquivos (fotos e PDFs)" usado={uso.arquivos_bytes} limite={uso.arquivos_limite_bytes} />
          </div>
        </section>
      )}
    </>
  );
}

interface Operacional {
  total: number; ativos: number; disponiveis: number; emManutencao: number; indisponiveis: number;
  manutPendentes: number; manutProgramadas: number; oleoProximas: number; oleoVencidas: number;
  ckRealizados: number; ckPendentes: number; ckIrregulares: number; segProximos: number; segVencidos: number; temSeguro: boolean;
}

async function carregarOperacional(veiculo: string): Promise<Operacional> {
  let qVe = supabase.from('veiculos').select('id, status');
  let qMp = supabase.from('manutencoes').select('id', { count: 'exact', head: true }).in('status', ['pendente', 'em_analise']);
  let qMg = supabase.from('manutencoes').select('id', { count: 'exact', head: true }).in('status', ['programada', 'em_manutencao']);
  let qOl = supabase.from('vw_oleo_situacao').select('veiculo_id, sinaleiro').in('sinaleiro', ['amarelo', 'vermelho']);
  if (veiculo) { qVe = qVe.eq('id', veiculo); qMp = qMp.eq('veiculo_id', veiculo); qMg = qMg.eq('veiculo_id', veiculo); qOl = qOl.eq('veiculo_id', veiculo); }
  const [ve, mp, mg, ol, ck, ap, vs] = await Promise.all([
    qVe, qMp, qMg, qOl,
    supabase.rpc('checklist_semana', {}),
    supabase.from('vw_apolices_situacao').select('id, sinaleiro, dias_restantes').eq('status', 'vigente'),
    veiculo ? supabase.from('vw_veiculos_seguro').select('veiculo_id, sinaleiro, dias_restantes').eq('veiculo_id', veiculo) : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [ve, mp, mg, ol, ck, ap, vs]) if (r.error) throw r.error;
  const vs1 = (ve.data ?? []) as { status: string }[];
  const semana = ((ck.data ?? []) as { veiculo_id: string; sinaleiro: string }[]).filter((x) => !veiculo || x.veiculo_id === veiculo);
  const oleo = (ol.data ?? []) as { sinaleiro: string }[];
  const seg = veiculo ? ((vs.data ?? []) as { sinaleiro: string }[]) : ((ap.data ?? []) as { sinaleiro: string }[]);
  return {
    total: vs1.length, ativos: vs1.filter((x) => x.status !== 'inativo').length,
    disponiveis: vs1.filter((x) => x.status === 'disponivel').length, emManutencao: vs1.filter((x) => x.status === 'em_manutencao').length,
    indisponiveis: vs1.filter((x) => x.status === 'indisponivel').length,
    manutPendentes: mp.count ?? 0, manutProgramadas: mg.count ?? 0,
    oleoProximas: oleo.filter((x) => x.sinaleiro === 'amarelo').length, oleoVencidas: oleo.filter((x) => x.sinaleiro === 'vermelho').length,
    ckRealizados: semana.filter((x) => !['cinza', 'dispensado'].includes(x.sinaleiro)).length,
    ckPendentes: semana.filter((x) => x.sinaleiro === 'cinza').length,
    ckIrregulares: semana.filter((x) => x.sinaleiro === 'amarelo' || x.sinaleiro === 'vermelho').length,
    segProximos: seg.filter((x) => x.sinaleiro === 'amarelo' || x.sinaleiro === 'laranja').length,
    segVencidos: seg.filter((x) => x.sinaleiro === 'vermelho').length,
    temSeguro: !!(ap.data ?? []).length,
  };
}

interface DadosGestao {
  periodo: PainelGerencial; evolucao: PainelGerencial; operacional: Operacional;
  diario: { data: string; valor: number; categoria: string }[] | null;
  acimaMeta: { veiculo_id: string; excedente_pct: number; media_realizada_kml: number | null; media_esperada_kml: number | null }[];
}

const GRUPOS_GRAFICO = [
  { chave: 'combustivel', nome: 'Combustível', cor: '#3d8bf0' }, { chave: 'preventiva', nome: 'Preventiva', cor: '#34d399' },
  { chave: 'corretiva', nome: 'Corretiva', cor: '#f59e0b' }, { chave: 'pneus', nome: 'Pneus', cor: '#a78bfa' },
  { chave: 'oleo', nome: 'Óleo e filtros', cor: '#2dd4bf' }, { chave: 'seguros', nome: 'Seguros', cor: '#c084fc' },
  { chave: 'outras', nome: 'Outras', cor: '#94a3b8' },
] as const;

function PainelGestao({ alertas }: { alertas: Alerta[] | null }) {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState<FiltroGerencialT>(filtroInicial);
  const [dados, setDados] = useState<DadosGestao | null>(null);
  const [erro, setErro] = useState('');
  const periodo = periodoDoFiltro(filtro);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setDados(null); setErro('');
      try {
        const { de, ate } = periodoDoFiltro(filtro);
        const jan = janelaEvolucao(de, ate);
        let qDi = supabase.from('vw_despesas').select('data, valor, categoria').gte('data', de).lte('data', ate);
        let qAm = supabase.from('vw_consumo_intervalos').select('veiculo_id, excedente_pct, media_realizada_kml, media_esperada_kml')
          .gt('excedente_pct', 0).gte('data_fim', de).lte('data_fim', ate);
        if (filtro.veiculo) { qDi = qDi.eq('veiculo_id', filtro.veiculo); qAm = qAm.eq('veiculo_id', filtro.veiculo); }
        const [p, e, op, di, am] = await Promise.all([
          carregarPainel(de, ate, filtro.veiculo),
          jan.de === de ? null : carregarPainel(jan.de, ate, filtro.veiculo),
          carregarOperacional(filtro.veiculo),
          filtro.modo === 'mes' ? qDi.range(0, 9999) : null,
          qAm.range(0, 999),
        ]);
        if (di?.error) throw di.error;
        if (am.error) throw am.error;
        if (vivo) setDados({ periodo: p, evolucao: e ?? p, operacional: op,
          diario: di ? ((di.data ?? []) as { data: string; valor: number; categoria: string }[]).map((x) => ({ ...x, valor: Number(x.valor) })) : null,
          acimaMeta: (am.data ?? []) as DadosGestao['acimaMeta'] });
      } catch (e) { if (vivo) setErro(mensagemErro(e)); }
    })();
    return () => { vivo = false; };
  }, [filtro]);

  return (
    <div className="space-y-4">
      <FiltroGerencial filtro={filtro} aoMudar={setFiltro} veiculos={veiculos} />
      <p className="text-sm text-slate-500" aria-live="polite">
        {periodo.rotulo}{filtro.veiculo ? ` · placa ${exibirPlaca(veiculos.find((v) => v.id === filtro.veiculo)?.placa ?? '')}` : ' · todos os veículos'}
        {filtro.categoria ? ` · ${CATEGORIAS_DESPESA[filtro.categoria]}` : ''}
      </p>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!dados && !erro && <Carregando />}
      {dados && <ConteudoGestao dados={dados} filtro={filtro} veiculos={veiculos} alertas={alertas} />}
    </div>
  );
}

function ConteudoGestao({ dados, filtro, veiculos, alertas }:
  { dados: DadosGestao; filtro: FiltroGerencialT; veiculos: OpcaoVeiculo[]; alertas: Alerta[] | null }) {
  const op = dados.operacional;
  const qtdVeic = filtro.veiculo ? 1 : op.ativos;
  const f = useMemo(() => indicadoresFinanceiros(dados.periodo, qtdVeic, filtro.categoria), [dados, qtdVeic, filtro.categoria]);
  const placa = useMemo(() => Object.fromEntries(veiculos.map((v) => [v.id, v])), [veiculos]);
  const { de, ate } = periodoDoFiltro(filtro);
  const meses = mesesEntre(dados.evolucao.de, ate).slice(-Math.max(12, mesesEntre(de, ate).length));
  const rotMeses = meses.map((m) => nomeMes(m, true));
  const despEvol = filtrarCategoria(dados.evolucao.despesas, filtro.categoria);
  const serieGrupo = (g: string) => seriePorMes(despEvol.filter((x) => (GRUPO_CATEGORIA[x.categoria] ?? 'outras') === g), meses, (x) => x.valor);
  const gruposEvol = GRUPOS_GRAFICO.map((g) => ({ nome: g.nome, cor: g.cor, valores: serieGrupo(g.chave) })).filter((s) => s.valores.some((v) => v));
  const totaisMes = seriePorMes(despEvol, meses, (x) => x.valor);
  const porCategoria = somarPor(filtrarCategoria(dados.periodo.despesas, filtro.categoria), (x) => x.categoria, (x) => x.valor);
  const porVeiculo = custoPorVeiculo(dados.periodo, filtro.categoria).filter((x) => x.total > 0);
  const consumo = consumoPorVeiculo(dados.periodo.consumo);
  const maxGasto = porVeiculo[0]?.total ?? 1;
  const maxKml = consumo[0]?.kml ?? 1;
  const nd = (v: number | null, fmt: (n: number) => string) => (v == null ? INDISPONIVEL : fmt(v));
  const acima = new Map<string, DadosGestao['acimaMeta'][number]>();
  for (const i of dados.acimaMeta) if (!acima.has(i.veiculo_id) || Number(i.excedente_pct) > Number(acima.get(i.veiculo_id)!.excedente_pct)) acima.set(i.veiculo_id, i);
  const rankingMeta = [...acima.values()].sort((a, b) => Number(b.excedente_pct) - Number(a.excedente_pct));

  return (
    <>
      <section aria-labelledby="t-operacao">
        <h2 id="t-operacao" className="mb-2 text-sm font-bold tracking-wide text-slate-900 uppercase">Situação da frota agora</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7">
          <Kpi titulo="Veículos cadastrados" valor={op.total} link="/veiculos" dica={`${op.ativos} ativo(s)`} />
          <Kpi titulo="Veículos ativos" valor={op.ativos} link="/veiculos" />
          <Kpi titulo="Disponíveis" valor={op.disponiveis} cor="verde" dica="Prontos para rodar" />
          <Kpi titulo="Em manutenção" valor={op.emManutencao} cor={op.emManutencao ? 'amarelo' : undefined} link="/manutencoes" />
          <Kpi titulo="Indisponíveis" valor={op.indisponiveis} cor={op.indisponiveis ? 'vermelho' : undefined} />
          <Kpi titulo="Manutenções pendentes" valor={op.manutPendentes} link="/manutencoes" dica="Pendentes ou em análise" cor={op.manutPendentes ? 'amarelo' : 'verde'} />
          <Kpi titulo="Manutenções programadas" valor={op.manutProgramadas} link="/manutencoes" dica="Programadas ou na oficina" />
          <Kpi titulo="Trocas de óleo próximas" valor={op.oleoProximas} link="/troca-de-oleo" cor={op.oleoProximas ? 'amarelo' : 'verde'} />
          <Kpi titulo="Trocas de óleo vencidas" valor={op.oleoVencidas} link="/troca-de-oleo" cor={op.oleoVencidas ? 'vermelho' : 'verde'} />
          <Kpi titulo="Checklists realizados na semana" valor={op.ckRealizados} link="/checklists" />
          <Kpi titulo="Checklists pendentes na semana" valor={op.ckPendentes} link="/checklists" cor={op.ckPendentes ? 'amarelo' : 'verde'} />
          <Kpi titulo="Checklists com irregularidades" valor={op.ckIrregulares} link="/checklists" cor={op.ckIrregulares ? 'vermelho' : 'verde'} />
          <Kpi titulo="Seguros próximos do vencimento" valor={op.temSeguro ? op.segProximos : INDISPONIVEL} link="/seguros"
            dica={op.temSeguro ? undefined : 'Nenhuma apólice cadastrada'} cor={op.segProximos ? 'amarelo' : undefined} />
          <Kpi titulo="Seguros vencidos" valor={op.temSeguro ? op.segVencidos : INDISPONIVEL} link="/seguros" cor={op.segVencidos ? 'vermelho' : undefined} />
        </div>
      </section>

      <section aria-labelledby="t-custos">
        <h2 id="t-custos" className="mt-2 mb-2 text-sm font-bold tracking-wide text-slate-900 uppercase">Custos do período</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <Kpi titulo="Custo total da frota" valor={formatarMoeda(f.total)} destaque link="/despesas" />
          <Kpi titulo="Combustíveis" valor={formatarMoeda(f.combustivel)} link="/abastecimentos" dica={f.litros ? `${formatarDecimal(f.litros, 0)} L` : undefined} />
          <Kpi titulo="Manutenção preventiva" valor={formatarMoeda(f.preventiva)} link="/manutencoes" />
          <Kpi titulo="Manutenção corretiva" valor={formatarMoeda(f.corretiva)} link="/manutencoes" />
          <Kpi titulo="Pneus" valor={formatarMoeda(f.pneus)} link="/pneus" dica="Pneus, recapagens e borracharia" />
          <Kpi titulo="Troca de óleo" valor={formatarMoeda(f.oleo)} link="/troca-de-oleo" dica="Óleo, mão de obra e filtros" />
          <Kpi titulo="Seguros" valor={filtro.veiculo ? INDISPONIVEL : formatarMoeda(f.seguros)} link="/seguros"
            dica={filtro.veiculo ? 'Seguro é da frota (sem rateio por placa)' : 'Só parcelas pagas'} />
          <Kpi titulo="Custo médio por veículo" valor={nd(f.custoMedioVeiculo, formatarMoeda)} dica={filtro.veiculo ? 'Placa escolhida' : `${qtdVeic} veículo(s) ativo(s)`} />
          <Kpi titulo="Quilometragem percorrida" valor={nd(f.km, (n) => formatarDecimal(n, 0))} unidade={f.km == null ? undefined : 'km'}
            dica={f.km == null ? 'Leituras de km insuficientes' : 'Pelas leituras de km'} />
          <Kpi titulo="Consumo médio" valor={nd(f.consumo, (n) => formatarDecimal(n, 2))} unidade={f.consumo == null ? undefined : 'km/L'}
            dica={f.consumo == null ? 'Precisa de 2 tanques cheios' : 'De tanque cheio a tanque cheio'} link="/abastecimentos?aba=consumo" />
          <Kpi titulo="Custo por km rodado" valor={nd(f.custoKm, formatarMoeda)} dica={f.custoKm == null ? 'Sem km no período' : 'Custo total ÷ km'} />
          <Kpi titulo="Outras despesas" valor={formatarMoeda(f.outras)} link="/outras-despesas" />
        </div>
      </section>

      {dados.diario && (
        <Painel titulo="Gasto diário da frota" descricao="Todas as despesas lançadas no mês, por dia">
          <Diario dados={dados.diario.filter((x) => !filtro.categoria || x.categoria === filtro.categoria)} de={de} ate={ate} />
        </Painel>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Painel titulo="Evolução mensal dos custos" descricao={`Últimos ${meses.length} meses, por tipo de despesa`}>
          <GraficoBarras rotulos={rotMeses} series={gruposEvol.length ? gruposEvol : [{ nome: 'Total', cor: '#3d8bf0', valores: totaisMes }]} formatar={formatarMoeda} empilhado />
        </Painel>
        <Painel titulo="Despesas por categoria" descricao="No período escolhido">
          <Rosca partes={GRUPOS_DESPESA.map((g) => ({ nome: g.nome, cor: g.cor, valor: g.categorias.reduce((t, c) => t + (porCategoria[c] ?? 0), 0) }))}
            centro={f.total >= 1000 ? `${formatarDecimal(f.total / 1000, 1)} mil` : formatarDecimal(f.total, 0)} subcentro="R$ no período" formatar={formatarMoeda} />
        </Painel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Painel titulo="Despesas por veículo" descricao="Toque para abrir o Veículo 360">
          {porVeiculo.length ? porVeiculo.slice(0, 8).map((x) => (
            <LinhaRanking key={x.veiculo_id} nome={exibirPlaca(placa[x.veiculo_id]?.placa ?? '')} detalhe={x.custoKm != null ? `${formatarMoeda(x.custoKm)}/km` : placa[x.veiculo_id]?.modelo}
              valor={formatarMoeda(x.total)} pct={(x.total / maxGasto) * 100} link={`/veiculo-360?id=${x.veiculo_id}`} />
          )) : <p className="text-sm text-slate-500">Nenhuma despesa por placa no período.</p>}
        </Painel>
        <Painel titulo="Consumo médio por caminhão" descricao="km/L de tanque cheio a tanque cheio">
          {consumo.length ? consumo.slice(0, 8).map((x) => (
            <LinhaRanking key={x.veiculo_id} nome={exibirPlaca(placa[x.veiculo_id]?.placa ?? '')} detalhe={`${formatarDecimal(x.distancia, 0)} km · ${formatarDecimal(x.litros, 0)} L`}
              valor={`${formatarDecimal(x.kml, 2)} km/L`} pct={(x.kml / maxKml) * 100} cor={acima.has(x.veiculo_id) ? 'amarelo' : 'azul'} link={`/veiculo-360?id=${x.veiculo_id}`} />
          )) : <p className="text-sm text-slate-500">{INDISPONIVEL}: precisa de dois abastecimentos de tanque cheio na mesma placa.</p>}
        </Painel>
        <Painel titulo="Consumo acima da meta" descricao="Pior intervalo de tanque cheio no período">
          {rankingMeta.length ? rankingMeta.slice(0, 6).map((x) => (
            <LinhaRanking key={x.veiculo_id} nome={exibirPlaca(placa[x.veiculo_id]?.placa ?? '')} cor={Number(x.excedente_pct) > 10 ? 'vermelho' : 'amarelo'}
              pct={(Number(x.excedente_pct) / Number(rankingMeta[0].excedente_pct)) * 100}
              detalhe={`${formatarDecimal(x.media_realizada_kml, 1)} km/L · meta ${formatarDecimal(x.media_esperada_kml, 1)}`} valor={`+${formatarDecimal(Number(x.excedente_pct), 1)}%`}
              link={`/veiculo-360?id=${x.veiculo_id}`} />
          )) : <p className="text-sm text-slate-500">Nenhuma placa acima da meta de consumo no período.</p>}
        </Painel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Painel titulo="Manutenção preventiva x corretiva" descricao="Valor realizado por mês">
          <GraficoBarras rotulos={rotMeses} formatar={formatarMoeda} series={[
            { nome: 'Preventiva', cor: '#34d399', valores: serieGrupo('preventiva') },
            { nome: 'Corretiva', cor: '#f59e0b', valores: serieGrupo('corretiva') }]} />
        </Painel>
        <Painel titulo="Evolução dos gastos com abastecimento" descricao="Valor abastecido por mês">
          <GraficoBarras rotulos={rotMeses} formatar={formatarMoeda}
            series={[{ nome: 'Abastecimento', cor: '#3d8bf0', valores: seriePorMes(dados.evolucao.abastecimentos, meses, (x) => x.valor) }]} />
        </Painel>
      </div>

      <div className="grid gap-4">
        <Painel titulo="Comparativo mensal de despesas" descricao="Total de cada mês e variação sobre o mês anterior">
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Mês</th>{GRUPOS_GRAFICO.map((g) => <th key={g.chave} className="text-right">{g.nome}</th>)}<th className="text-right">Total</th><th className="text-right">Variação</th></tr></thead>
              <tbody>
                {meses.map((m, i) => {
                  const vr = i ? variacao(totaisMes[i], totaisMes[i - 1]) : null;
                  return (
                    <tr key={m}>
                      <td className="whitespace-nowrap">{nomeMes(m, true)}</td>
                      {GRUPOS_GRAFICO.map((g) => <td key={g.chave} className="text-right whitespace-nowrap">{formatarMoeda(serieGrupo(g.chave)[i])}</td>)}
                      <td className="text-right font-semibold whitespace-nowrap">{formatarMoeda(totaisMes[i])}</td>
                      <td className={`text-right whitespace-nowrap ${vr == null ? 'text-slate-500' : vr > 0 ? 'text-red-400' : 'text-green-600'}`}>
                        {vr == null ? '—' : `${vr > 0 ? '▲' : '▼'} ${formatarDecimal(Math.abs(vr), 1)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Painel>
        <PontosAtencao alertas={alertas} />
      </div>

      <div className="flex justify-end gap-4">
        <Link to="/despesas" className="inline-flex items-center gap-1 text-sm font-semibold text-nuzda-700 hover:text-nuzda-900">Controle de despesas <ChevronRight className="h-4 w-4" /></Link>
        <Link to="/relatorios" className="inline-flex items-center gap-1 text-sm font-semibold text-nuzda-700 hover:text-nuzda-900">Relatórios <ChevronRight className="h-4 w-4" /></Link>
      </div>
    </>
  );
}

function Diario({ dados, de, ate }: { dados: { data: string; valor: number }[]; de: string; ate: string }) {
  const dias = diasDoPeriodo(de, ate);
  const porDia = somarPor(dados, (x) => x.data, (x) => x.valor);
  const valores = dias.map((d) => porDia[d] ?? 0);
  const maior = valores.indexOf(Math.max(...valores));
  return <GraficoDiario valores={valores} rotulos={dias.map((d) => d.slice(8))} formatar={formatarMoeda} destaque={valores.some((v) => v) ? maior : undefined} />;
}

function PainelManutencao({ manut, alertas }: { manut: ResumoManutencao; alertas: Alerta[] | null }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Manutenções em aberto" valor={manut.manut} link="/manutencoes" dica="Pendentes, programadas ou na oficina" />
        <Kpi titulo="Troca de óleo" valor={manut.oleo} link="/troca-de-oleo" dica="Vencidas ou próximas" cor={manut.oleo ? 'amarelo' : 'verde'} />
        <Kpi titulo="Checklists da semana" valor={`${manut.enviados}/${manut.total}`} link="/checklists"
          dica={manut.total - manut.enviados ? `${manut.total - manut.enviados} placa(s) pendente(s)` : 'Todas as placas enviaram'}
          cor={manut.total - manut.enviados ? 'amarelo' : 'verde'} />
        <Kpi titulo="Pendências do checklist" valor={manut.pendencias} link="/checklists?aba=pendencias" dica="Abertas ou em manutenção"
          cor={manut.pendencias ? 'vermelho' : 'verde'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2"><PontosAtencao alertas={alertas} /></div>
    </div>
  );
}

function PontosAtencao({ alertas }: { alertas: Alerta[] | null }) {
  const grupos = useMemo(() => {
    const m = new Map<string, { qtd: number; vermelho: boolean; link: string }>();
    for (const a of alertas ?? []) {
      const g = m.get(a.grupo) ?? { qtd: 0, vermelho: false, link: a.link };
      g.qtd++; g.vermelho ||= a.gravidade === 'vermelho';
      m.set(a.grupo, g);
    }
    return [...m.entries()].sort((a, b) => Number(b[1].vermelho) - Number(a[1].vermelho) || b[1].qtd - a[1].qtd);
  }, [alertas]);
  return (
    <Painel titulo="Pontos de atenção" descricao="Calculados agora a partir dos lançamentos"
      acoes={<Link to="/alertas" className="text-xs font-semibold text-nuzda-700 hover:text-nuzda-900">Ver todos</Link>}>
      {!alertas ? <Carregando /> : grupos.length ? (
        <ul className="space-y-1.5">
          {grupos.map(([nome, g]) => (
            <li key={nome}>
              <Link to={g.link} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-painel-2 px-3 py-2 text-sm hover:border-nuzda-500">
                <i className={`h-2.5 w-2.5 shrink-0 rounded-full ${g.vermelho ? 'bg-red-500' : 'bg-amber-400'}`} />
                <span className="text-slate-800">{nome}</span>
                <b className="ml-auto text-slate-900">{g.qtd}</b>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Nenhum alerta no momento.</p>}
    </Painel>
  );
}

