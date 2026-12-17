// Controle consolidado de despesas (Fase 5): por placa, categoria, mês e ano, com custo por km.
// Fonte única: vw_despesas pelo painel_gerencial — a mesma despesa nunca entra duas vezes.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { formatarData, formatarDecimal, formatarMoeda, INDISPONIVEL } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { useVeiculosOpcoes } from '../../lib/opcoes';
import { CATEGORIAS_DESPESA } from '../../lib/rotulos';
import {
  carregarPainel, custoPorVeiculo, filtrarCategoria, filtroInicial, GRUPO_CATEGORIA, indicadoresFinanceiros, mesesEntre, nomeMes,
  periodoDoFiltro, seriePorMes, somar, somarPor, type FiltroGerencial as Filtro, type PainelGerencial,
} from '../../lib/gerencial';
import { Aviso, CabecalhoPagina, Carregando, Paginacao } from '../../componentes/ui';
import { Abas, Exportar } from '../../componentes/lancamentos';
import { Kpi } from '../../componentes/painel';
import { FiltroGerencial } from '../../componentes/FiltroGerencial';

type Aba = 'placa' | 'categoria' | 'mes' | 'ano' | 'lancamentos';
const GRUPOS: [string, string][] = [['combustivel', 'Combustível'], ['preventiva', 'Preventiva'], ['corretiva', 'Corretiva'],
  ['pneus', 'Pneus'], ['oleo', 'Óleo e filtros'], ['seguros', 'Seguros'], ['outras', 'Outras']];
const ORIGEM: Record<string, [string, string]> = {
  abastecimento: ['Abastecimento', '/abastecimentos'], troca_oleo: ['Troca de óleo', '/troca-de-oleo'], troca_oleo_filtros: ['Troca de óleo', '/troca-de-oleo'],
  pneus: ['Pneus', '/pneus'], manutencao: ['Manutenção', '/manutencoes'], outra: ['Outras despesas', '/outras-despesas'], seguro_parcela: ['Seguros', '/seguros'],
};

export function ControleDespesas() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [aba, setAba] = useState<Aba>('placa');
  const [p, setP] = useState<PainelGerencial | null>(null);
  const [erro, setErro] = useState('');
  const per = periodoDoFiltro(filtro);

  useEffect(() => {
    let vivo = true;
    setP(null); setErro('');
    const { de, ate } = periodoDoFiltro(filtro);
    carregarPainel(de, ate, filtro.veiculo).then((x) => vivo && setP(x)).catch((e) => vivo && setErro(mensagemErro(e)));
    return () => { vivo = false; };
  }, [filtro]);

  const placa = useMemo(() => Object.fromEntries(veiculos.map((v) => [v.id, v])), [veiculos]);
  const ativos = veiculos.filter((v) => v.status !== 'inativo').length;
  const f = p ? indicadoresFinanceiros(p, filtro.veiculo ? 1 : ativos, filtro.categoria) : null;
  const rotuloFiltros = [filtro.veiculo ? `Placa ${exibirPlaca(placa[filtro.veiculo]?.placa ?? '')}` : 'Todos os veículos',
    filtro.categoria ? CATEGORIAS_DESPESA[filtro.categoria] : 'Todas as categorias'].join(' · ');

  return (
    <>
      <CabecalhoPagina titulo="Controle de despesas" subtitulo="Todas as despesas dos módulos, sem contar a mesma despesa duas vezes"
        icone={<Wallet className="h-5 w-5" />} cor="#0EA5E9" />
      <FiltroGerencial filtro={filtro} aoMudar={setFiltro} veiculos={veiculos} />
      <p className="mt-2 mb-4 text-sm text-slate-500">{per.rotulo} · {rotuloFiltros}</p>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!p && !erro && <Carregando />}
      {p && f && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Kpi titulo="Custo total" valor={formatarMoeda(f.total)} destaque dica="Despesas efetivas (pagas/realizadas)" />
            <Kpi titulo="Custo por km" valor={f.custoKm == null ? INDISPONIVEL : formatarMoeda(f.custoKm)}
              dica={f.km == null ? 'Sem leituras de km no período' : `${formatarDecimal(f.km, 0)} km rodados`} />
            <Kpi titulo="Manutenção: orçado" valor={formatarMoeda(p.manutencoes.orcado)} dica={`${p.manutencoes.concluidas} concluída(s) no período`} />
            <Kpi titulo="Manutenção: realizado" valor={formatarMoeda(p.manutencoes.realizado)}
              dica={`Em aberto orçado: ${formatarMoeda(p.manutencoes.orcado_em_aberto)}`} />
            <Kpi titulo="Seguros: prêmio contratado" valor={p.seguros ? formatarMoeda(p.seguros.premio_contratado) : INDISPONIVEL}
              dica={p.seguros ? 'Apólices iniciadas no período (não é despesa)' : 'Seguro é da frota, sem rateio por placa'} />
            <Kpi titulo="Seguros: parcelas pagas" valor={p.seguros ? formatarMoeda(p.seguros.pago) : INDISPONIVEL}
              dica={p.seguros ? `A pagar: ${formatarMoeda(p.seguros.a_pagar)}` : undefined} />
          </div>
          <Abas<Aba> atual={aba} aoMudar={setAba} abas={[['placa', 'Por placa'], ['categoria', 'Por categoria'], ['mes', 'Por mês'],
            ['ano', 'Por ano'], ['lancamentos', 'Lançamentos']]} />
          {aba === 'placa' && <PorPlaca p={p} filtro={filtro} placa={placa} periodo={per.rotulo} />}
          {aba === 'categoria' && <PorCategoria p={p} filtro={filtro} periodo={per.rotulo} />}
          {aba === 'mes' && <PorMes p={p} filtro={filtro} periodo={per.rotulo} />}
          {aba === 'ano' && <PorAno p={p} filtro={filtro} periodo={per.rotulo} />}
          {aba === 'lancamentos' && <Lancamentos filtro={filtro} placa={placa} periodo={per.rotulo} />}
          <p className="mt-3 text-xs text-slate-500">Valores efetivos: abastecimentos, trocas de óleo, pneus, manutenções concluídas (valor realizado), outras despesas e
            parcelas de seguro pagas. Troca de óleo ou pneus ligados a uma manutenção são descontados dela para não somar duas vezes. Orçado e prêmio contratado aparecem só como referência.</p>
        </>
      )}
    </>
  );
}

type Placas = Record<string, { placa: string; modelo: string }>;

function PorPlaca({ p, filtro, placa, periodo }: { p: PainelGerencial; filtro: Filtro; placa: Placas; periodo: string }) {
  const linhas = custoPorVeiculo(p, filtro.categoria);
  const semPlaca = somar(filtrarCategoria(p.despesas, filtro.categoria).filter((x) => !x.veiculo_id), (x) => x.valor);
  const todas = [...linhas.map((l) => ({ ...l, nome: exibirPlaca(placa[l.veiculo_id]?.placa ?? '') })),
    ...(semPlaca ? [{ veiculo_id: '', nome: 'Sem placa (seguros da frota)', total: semPlaca, km: null, custoKm: null, grupos: { seguros: semPlaca } as Record<string, number> }] : [])];
  return (
    <>
      <div className="mb-3 flex justify-end">
        <Exportar nome={`despesas-por-placa-${filtro.modo}`} titulo="Despesas por placa (custo acumulado)" periodo={periodo} linhas={todas} colunas={[
          { titulo: 'Placa', valor: (l) => l.nome }, ...GRUPOS.map(([k, n]) => ({ titulo: n, valor: (l: (typeof todas)[number]) => l.grupos[k] ?? 0 })),
          { titulo: 'Total', valor: (l) => l.total }, { titulo: 'Km rodados', valor: (l) => l.km }, { titulo: 'Custo por km', valor: (l) => l.custoKm },
        ]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Placa</th>{GRUPOS.map(([k, n]) => <th key={k} className="text-right">{n}</th>)}<th className="text-right">Total</th><th className="text-right">Km</th><th className="text-right">Custo/km</th></tr></thead>
          <tbody>
            {!todas.length && <tr><td colSpan={GRUPOS.length + 4} className="py-6 text-center text-slate-500">Nenhuma despesa no período.</td></tr>}
            {todas.map((l) => (
              <tr key={l.veiculo_id || 'frota'}>
                <td className="font-medium whitespace-nowrap">{l.veiculo_id ? <Link className="text-nuzda-700 hover:underline" to={`/veiculo-360?id=${l.veiculo_id}`}>{l.nome}</Link> : l.nome}</td>
                {GRUPOS.map(([k]) => <td key={k} className="text-right whitespace-nowrap">{l.grupos[k] ? formatarMoeda(l.grupos[k]) : '—'}</td>)}
                <td className="text-right font-semibold whitespace-nowrap">{formatarMoeda(l.total)}</td>
                <td className="text-right whitespace-nowrap">{l.km == null ? '—' : formatarDecimal(l.km, 0)}</td>
                <td className="text-right whitespace-nowrap">{l.custoKm == null ? '—' : formatarMoeda(l.custoKm)}</td>
              </tr>
            ))}
          </tbody>
          {todas.length > 0 && (
            <tfoot><tr className="font-bold">
              <td>Total da frota</td>
              {GRUPOS.map(([k]) => <td key={k} className="text-right whitespace-nowrap">{formatarMoeda(somar(todas, (l) => l.grupos[k] ?? 0))}</td>)}
              <td className="text-right whitespace-nowrap">{formatarMoeda(somar(todas, (l) => l.total))}</td><td /><td />
            </tr></tfoot>
          )}
        </table>
      </div>
    </>
  );
}

function PorCategoria({ p, filtro, periodo }: { p: PainelGerencial; filtro: Filtro; periodo: string }) {
  const d = filtrarCategoria(p.despesas, filtro.categoria);
  const total = somar(d, (x) => x.valor);
  const val = somarPor(d, (x) => x.categoria, (x) => x.valor);
  const qtd = somarPor(d, (x) => x.categoria, (x) => x.qtd);
  const linhas = Object.keys(CATEGORIAS_DESPESA).filter((c) => val[c]).map((c) => ({ c, nome: CATEGORIAS_DESPESA[c], valor: val[c], qtd: qtd[c], pct: total ? (val[c] / total) * 100 : 0 }))
    .sort((a, b) => b.valor - a.valor);
  return (
    <>
      <div className="mb-3 flex justify-end">
        <Exportar nome={`despesas-por-categoria-${filtro.modo}`} titulo="Despesas por categoria" periodo={periodo} linhas={linhas} colunas={[
          { titulo: 'Categoria', valor: (l) => l.nome }, { titulo: 'Lançamentos', valor: (l) => l.qtd }, { titulo: 'Valor', valor: (l) => l.valor },
          { titulo: '% do total', valor: (l) => Math.round(l.pct * 10) / 10 }]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Categoria</th><th className="text-right">Lançamentos</th><th className="text-right">Valor</th><th className="text-right">% do total</th></tr></thead>
          <tbody>
            {!linhas.length && <tr><td colSpan={4} className="py-6 text-center text-slate-500">Nenhuma despesa no período.</td></tr>}
            {linhas.map((l) => (
              <tr key={l.c}><td>{l.nome}</td><td className="text-right">{l.qtd}</td><td className="text-right">{formatarMoeda(l.valor)}</td>
                <td className="text-right">{formatarDecimal(l.pct, 1)}%</td></tr>
            ))}
          </tbody>
          {linhas.length > 0 && <tfoot><tr className="font-bold"><td>Total</td><td className="text-right">{somar(linhas, (l) => l.qtd)}</td>
            <td className="text-right">{formatarMoeda(total)}</td><td className="text-right">100%</td></tr></tfoot>}
        </table>
      </div>
    </>
  );
}

function TabelaTempo({ titulo, nome, rotulos, series, periodo }:
  { titulo: string; nome: string; rotulos: [string, string][]; series: Record<string, number[]>; periodo: string }) {
  const linhas = rotulos.map(([k, r], i) => ({ k, r, valores: GRUPOS.map(([g]) => series[g][i]), total: GRUPOS.reduce((t, [g]) => t + series[g][i], 0) }));
  return (
    <>
      <div className="mb-3 flex justify-end">
        <Exportar nome={nome} titulo={titulo} periodo={periodo} linhas={linhas} colunas={[
          { titulo: titulo.includes('ano') ? 'Ano' : 'Mês', valor: (l) => l.r },
          ...GRUPOS.map(([, n], i) => ({ titulo: n, valor: (l: (typeof linhas)[number]) => l.valores[i] })), { titulo: 'Total', valor: (l) => l.total }]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>{titulo.includes('ano') ? 'Ano' : 'Mês'}</th>{GRUPOS.map(([k, n]) => <th key={k} className="text-right">{n}</th>)}<th className="text-right">Total</th></tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.k}><td className="whitespace-nowrap">{l.r}</td>{l.valores.map((v, i) => <td key={i} className="text-right whitespace-nowrap">{v ? formatarMoeda(v) : '—'}</td>)}
                <td className="text-right font-semibold whitespace-nowrap">{formatarMoeda(l.total)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr className="font-bold"><td>Total</td>{GRUPOS.map(([g]) => <td key={g} className="text-right whitespace-nowrap">{formatarMoeda(somar(series[g], (x) => x))}</td>)}
            <td className="text-right whitespace-nowrap">{formatarMoeda(somar(linhas, (l) => l.total))}</td></tr></tfoot>
        </table>
      </div>
    </>
  );
}

function PorMes({ p, filtro, periodo }: { p: PainelGerencial; filtro: Filtro; periodo: string }) {
  const meses = mesesEntre(p.de, p.ate);
  const d = filtrarCategoria(p.despesas, filtro.categoria);
  const series = Object.fromEntries(GRUPOS.map(([g]) => [g, seriePorMes(d.filter((x) => (GRUPO_CATEGORIA[x.categoria] ?? 'outras') === g), meses, (x) => x.valor)]));
  return <TabelaTempo titulo="Despesas por mês" nome="despesas-por-mes" periodo={periodo} rotulos={meses.map((m) => [m, nomeMes(m, true)])} series={series} />;
}

function PorAno({ p, filtro, periodo }: { p: PainelGerencial; filtro: Filtro; periodo: string }) {
  const anos = [...new Set(mesesEntre(p.de, p.ate).map((m) => m.slice(0, 4)))];
  const d = filtrarCategoria(p.despesas, filtro.categoria).map((x) => ({ ...x, mes: x.mes.slice(0, 4) }));
  const series = Object.fromEntries(GRUPOS.map(([g]) => [g, seriePorMes(d.filter((x) => (GRUPO_CATEGORIA[x.categoria] ?? 'outras') === g), anos, (x) => x.valor)]));
  return <TabelaTempo titulo="Despesas por ano" nome="despesas-por-ano" periodo={periodo} rotulos={anos.map((a) => [a, a])} series={series} />;
}

interface Lancamento { origem: string; origem_id: string; veiculo_id: string | null; data: string; categoria: string; valor: number; descricao: string | null }
const POR_PAGINA = 50;

function Lancamentos({ filtro, placa, periodo }: { filtro: Filtro; placa: Placas; periodo: string }) {
  const [lista, setLista] = useState<Lancamento[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [erro, setErro] = useState('');
  useEffect(() => { setPagina(1); }, [filtro]);
  useEffect(() => {
    const { de, ate } = periodoDoFiltro(filtro);
    let q = supabase.from('vw_despesas').select('origem, origem_id, veiculo_id, data, categoria, valor, descricao', { count: 'exact' })
      .gte('data', de).lte('data', ate).order('data', { ascending: false }).order('origem_id');
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.categoria) q = q.eq('categoria', filtro.categoria);
    q.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1).then(({ data, error, count }) => {
      if (error) setErro(mensagemErro(error));
      else { setLista(((data ?? []) as Lancamento[]).map((x) => ({ ...x, valor: Number(x.valor) }))); setTotal(count ?? 0); }
    });
  }, [filtro, pagina]);
  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!lista) return <Carregando />;
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm text-slate-500">{total} lançamento(s){total > POR_PAGINA ? ` · exportando a página atual` : ''}</span>
        <Exportar nome="despesas-lancamentos" titulo="Lançamentos de despesas" periodo={periodo} linhas={lista} colunas={[
          { titulo: 'Data', valor: (l) => formatarData(l.data) }, { titulo: 'Placa', valor: (l) => (l.veiculo_id ? exibirPlaca(placa[l.veiculo_id]?.placa ?? '') : 'Frota') },
          { titulo: 'Categoria', valor: (l) => CATEGORIAS_DESPESA[l.categoria] }, { titulo: 'Descrição', valor: (l) => l.descricao },
          { titulo: 'Origem', valor: (l) => ORIGEM[l.origem]?.[0] ?? l.origem }, { titulo: 'Valor', valor: (l) => l.valor }]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Data</th><th>Placa</th><th>Categoria</th><th>Descrição</th><th>Origem</th><th className="text-right">Valor</th></tr></thead>
          <tbody>
            {!lista.length && <tr><td colSpan={6} className="py-6 text-center text-slate-500">Nenhuma despesa no período.</td></tr>}
            {lista.map((l) => (
              <tr key={`${l.origem}-${l.origem_id}`}>
                <td className="whitespace-nowrap">{formatarData(l.data)}</td>
                <td className="whitespace-nowrap">{l.veiculo_id ? exibirPlaca(placa[l.veiculo_id]?.placa ?? '') : 'Frota'}</td>
                <td>{CATEGORIAS_DESPESA[l.categoria]}</td>
                <td className="text-sm text-slate-600">{l.descricao ?? '—'}</td>
                <td><Link className="text-nuzda-700 hover:underline" to={ORIGEM[l.origem]?.[1] ?? '/'}>{ORIGEM[l.origem]?.[0] ?? l.origem}</Link></td>
                <td className="text-right whitespace-nowrap">{formatarMoeda(l.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Paginacao pagina={pagina} total={total} porPagina={POR_PAGINA} aoMudar={setPagina} />
      </div>
    </>
  );
}
