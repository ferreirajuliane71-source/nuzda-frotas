import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { Aviso, Carregando } from '../componentes/ui';
import { GraficoDiario, Kpi, LinhaRanking, Painel, Rosca } from '../componentes/painel';
import { formatarDecimal, formatarMoeda } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { carregarMes, consumoMedio, diasDoPeriodo, GRUPOS_DESPESA, somaKm, type DadosMes } from '../lib/indicadores';
import { IndicadorCapacidade, type UsoArmazenamento } from './Configuracoes';
import { buscarAlertas, type Alerta } from './Alertas';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const moedaCurta = (n: number) => (n >= 10000 ? `R$ ${formatarDecimal(n / 1000, 1)} mil` : formatarMoeda(n));

interface ResumoManutencao { oleo: number; manut: number; pendencias: number; enviados: number; total: number }

export function Dashboard() {
  const { pode, suporte, usuario } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [dados, setDados] = useState<DadosMes | null>(null);
  const [manut, setManut] = useState<ResumoManutencao | null>(null);
  const [alertas, setAlertas] = useState<Alerta[] | null>(null);
  const [uso, setUso] = useState<UsoArmazenamento | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    (async () => {
      try {
        buscarAlertas(gestao).then(setAlertas).catch(() => setAlertas([]));
        const [o, m, p, ck] = await Promise.all([
          supabase.from('vw_oleo_situacao').select('veiculo_id', { count: 'exact', head: true }).in('sinaleiro', ['vermelho', 'amarelo']),
          supabase.from('manutencoes').select('id', { count: 'exact', head: true }).in('status', ['pendente', 'em_analise', 'programada', 'em_manutencao']),
          supabase.from('pendencias').select('id', { count: 'exact', head: true }).in('status', ['aguardando_analise', 'em_analise', 'em_manutencao']),
          supabase.rpc('checklist_semana', {}),
        ]);
        const semana = (ck.data ?? []) as { sinaleiro: string }[];
        setManut({ oleo: o.count ?? 0, manut: m.count ?? 0, pendencias: p.count ?? 0,
          enviados: semana.filter((x) => x.sinaleiro !== 'cinza').length, total: semana.length });
        if (gestao) setDados(await carregarMes());
        if (suporte) {
          const u = await supabase.rpc('uso_armazenamento');
          if (!u.error && u.data?.[0]) setUso(u.data[0] as UsoArmazenamento);
        }
      } catch (e) { setErro(mensagemErro(e)); }
    })();
  }, [gestao, suporte]);

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const [, mm, dd] = hoje.split('-').map(Number);
  const pronto = gestao ? !!dados && !!manut : !!manut;

  return (
    <>
      <div className="mb-5">
        <div className="eyebrow">Panorama da frota</div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">Olá, {usuario?.nome.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-slate-500">Mês de {MESES[mm - 1]} até hoje (01 a {String(dd).padStart(2, '0')}) · dados lançados no sistema</p>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!pronto && !erro && <Carregando />}
      {pronto && gestao && dados && manut && <PainelGestao dados={dados} manut={manut} alertas={alertas} />}
      {pronto && !gestao && manut && <PainelManutencao manut={manut} alertas={alertas} />}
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

function PainelGestao({ dados, manut, alertas }: { dados: DadosMes; manut: ResumoManutencao; alertas: Alerta[] | null }) {
  const c = useMemo(() => {
    const total = dados.despesas.reduce((t, x) => t + x.valor, 0);
    const variacao = dados.despesasAnterior > 0 ? ((total - dados.despesasAnterior) / dados.despesasAnterior) * 100 : null;
    const km = somaKm(dados.km);
    const dias = diasDoPeriodo(dados.de, dados.ate);
    const porDia = Object.fromEntries(dias.map((d) => [d, 0]));
    for (const x of dados.despesas) if (x.data in porDia) porDia[x.data] += x.valor;
    const valoresDia = dias.map((d) => porDia[d]);
    const maiorDia = valoresDia.indexOf(Math.max(...valoresDia));
    const partes = GRUPOS_DESPESA.map((g) => ({ nome: g.nome, cor: g.cor,
      valor: dados.despesas.filter((x) => g.categorias.includes(x.categoria)).reduce((t, x) => t + x.valor, 0) }));
    const porVeiculo = dados.veiculos.map((v) => ({ v, gasto: dados.despesas.filter((x) => x.veiculo_id === v.id).reduce((t, x) => t + x.valor, 0) }))
      .filter((x) => x.gasto > 0).sort((a, b) => b.gasto - a.gasto);
    // consumo acima da meta: pior intervalo do mês por veículo
    const acima = new Map<string, { pct: number; real: number | null; meta: number | null; custo: number }>();
    for (const i of dados.intervalos) {
      if (i.excedente_pct == null || Number(i.excedente_pct) <= 0) continue;
      const atual = acima.get(i.veiculo_id);
      const custo = (atual?.custo ?? 0) + Number(i.custo_excedente ?? 0);
      if (!atual || Number(i.excedente_pct) > atual.pct) acima.set(i.veiculo_id, { pct: Number(i.excedente_pct), real: i.media_realizada_kml, meta: i.media_esperada_kml, custo });
      else atual.custo = custo;
    }
    const placa = Object.fromEntries(dados.veiculos.map((v) => [v.id, v.placa]));
    const rankingConsumo = [...acima.entries()].filter(([id]) => placa[id]).sort((a, b) => b[1].pct - a[1].pct);
    const criticos = dados.checklist.reduce((t, x) => t + (x.criticos ?? 0), 0);
    return { total, variacao, km, dias, valoresDia, maiorDia, partes, porVeiculo, rankingConsumo, placa, criticos,
      consumo: consumoMedio(dados.intervalos) };
  }, [dados]);

  const rotulos = c.dias.map((d) => d.slice(8));
  const precoLitro = dados.litros > 0 ? dados.combustivel / dados.litros : null;
  const maxGasto = c.porVeiculo[0]?.gasto ?? 1;
  const maxPct = c.rankingConsumo[0]?.[1].pct ?? 1;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi titulo="Gasto total no mês" valor={moedaCurta(c.total)} destaque
          dica={c.variacao == null ? 'Sem base no mês anterior' : `${c.variacao > 0 ? '▲' : '▼'} ${formatarDecimal(Math.abs(c.variacao), 1)}% vs mesmo período do mês anterior`}
          cor={c.variacao == null ? undefined : c.variacao > 0 ? 'vermelho' : 'verde'} />
        <Kpi titulo="Combustível" valor={moedaCurta(dados.combustivel)} link="/abastecimentos"
          dica={`${formatarDecimal(dados.litros, 0)} L · ${precoLitro ? `${formatarMoeda(precoLitro)}/L` : 'sem abastecimentos'}`} />
        <Kpi titulo="Consumo médio" valor={c.consumo == null ? '—' : formatarDecimal(c.consumo, 2)} unidade={c.consumo == null ? undefined : 'km/L'}
          dica={c.consumo == null ? 'Precisa de 2 tanques cheios' : c.rankingConsumo.length ? `${c.rankingConsumo.length} placa(s) acima da meta` : 'Todas dentro da meta'}
          cor={c.rankingConsumo.length ? 'amarelo' : 'verde'} link="/abastecimentos?aba=consumo" />
        <Kpi titulo="Km rodada" valor={c.km == null ? '—' : formatarDecimal(c.km, 0)} unidade={c.km == null ? undefined : 'km'}
          dica={c.km && c.total ? `${formatarMoeda(c.total / c.km)} por km` : 'Pelas leituras de km do mês'} />
        <Kpi titulo="Checklists da semana" valor={`${manut.enviados}/${manut.total}`} link="/checklists"
          dica={c.criticos ? `${c.criticos} item(ns) crítico(s)` : manut.total - manut.enviados ? `${manut.total - manut.enviados} placa(s) pendente(s)` : 'Todas as placas enviaram'}
          cor={c.criticos ? 'vermelho' : manut.total - manut.enviados ? 'amarelo' : 'verde'} />
        <Kpi titulo="Manutenções em aberto" valor={manut.manut} link="/manutencoes"
          dica={manut.oleo ? `${manut.oleo} troca(s) de óleo vencida(s) ou próxima(s)` : 'Óleo em dia'} cor={manut.oleo ? 'amarelo' : 'verde'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Painel titulo="Gasto diário da frota" descricao="Todas as despesas lançadas, por dia">
          <GraficoDiario valores={c.valoresDia} rotulos={rotulos} formatar={formatarMoeda} destaque={c.total ? c.maiorDia : undefined} />
        </Painel>
        <Painel titulo="Composição do gasto" descricao="Por tipo de despesa no mês">
          <Rosca partes={c.partes} centro={c.total >= 1000 ? `${formatarDecimal(c.total / 1000, 1)} mil` : formatarDecimal(c.total, 0)} subcentro="R$ no mês" formatar={formatarMoeda} />
        </Painel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Painel titulo="Maior gasto por placa" descricao="Toque para abrir o Veículo 360">
          {c.porVeiculo.length ? c.porVeiculo.slice(0, 6).map(({ v, gasto }) => (
            <LinhaRanking key={v.id} nome={exibirPlaca(v.placa)} detalhe={v.modelo} valor={formatarMoeda(gasto)} pct={(gasto / maxGasto) * 100}
              link={`/veiculo-360?id=${v.id}`} />
          )) : <p className="text-sm text-slate-500">Nenhuma despesa lançada neste mês.</p>}
        </Painel>
        <Painel titulo="Consumo acima da meta" descricao="Pior intervalo de tanque cheio no mês">
          {c.rankingConsumo.length ? c.rankingConsumo.slice(0, 6).map(([id, x]) => (
            <LinhaRanking key={id} nome={exibirPlaca(c.placa[id])} cor={x.pct > 10 ? 'vermelho' : 'amarelo'} pct={(x.pct / maxPct) * 100}
              detalhe={`${formatarDecimal(x.real, 1)} km/L · meta ${formatarDecimal(x.meta, 1)}`} valor={`+${formatarDecimal(x.pct, 1)}%`}
              link={`/veiculo-360?id=${id}`} />
          )) : <p className="text-sm text-slate-500">Nenhuma placa acima da meta de consumo neste mês.</p>}
        </Painel>
        <PontosAtencao alertas={alertas} />
      </div>

      <div className="flex justify-end">
        <Link to="/veiculo-360" className="inline-flex items-center gap-1 text-sm font-semibold text-nuzda-700 hover:text-nuzda-900">
          Abrir Veículo 360 <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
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

