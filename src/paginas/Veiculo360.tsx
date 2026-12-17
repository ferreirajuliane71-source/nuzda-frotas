// Veículo 360: lista de placas à esquerda; ao tocar, abre o detalhe completo do veículo no mês.
// No celular o detalhe abre logo abaixo da placa tocada.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, Gauge, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { Aviso, CabecalhoPagina, Carregando } from '../componentes/ui';
import { Kpi, Painel } from '../componentes/painel';
import { BotaoComprovante } from '../componentes/comprovante';
import { formatarData, formatarDecimal, formatarKm, formatarLitros, formatarMoeda } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { CATEGORIAS_DESPESA, SINAL_CHECKLIST, STATUS_PENDENCIA } from '../lib/rotulos';
import { carregarMes, consumoMedio, diasDoPeriodo, type DadosMes, type VeiculoResumo } from '../lib/indicadores';

const COR_SINAL: Record<string, string> = { verde: 'bg-green-500', amarelo: 'bg-amber-400', laranja: 'bg-orange-500', vermelho: 'bg-red-500', cinza: 'bg-slate-400', dispensado: 'bg-slate-400' };
const STATUS_VEICULO: Record<string, string> = { disponivel: 'Disponível', em_manutencao: 'Em manutenção', indisponivel: 'Indisponível' };

function useTelaGrande() {
  const consulta = '(min-width: 1024px)';
  const [grande, setGrande] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const mudou = () => setGrande(m.matches);
    m.addEventListener('change', mudou);
    return () => m.removeEventListener('change', mudou);
  }, []);
  return grande;
}

export function Veiculo360() {
  const [params, setParams] = useSearchParams();
  const grande = useTelaGrande();
  const [dados, setDados] = useState<DadosMes | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => { carregarMes().then(setDados).catch((e) => setErro(mensagemErro(e))); }, []);

  const linhas = useMemo(() => (dados?.veiculos ?? []).map((v) => ({
    v,
    gasto: dados!.despesas.filter((x) => x.veiculo_id === v.id).reduce((t, x) => t + x.valor, 0),
    km: dados!.km[v.id],
    sinal: dados!.checklist.find((c) => c.veiculo_id === v.id)?.sinaleiro ?? 'cinza',
  })).sort((a, b) => b.gasto - a.gasto || a.v.placa.localeCompare(b.v.placa)), [dados]);
  const filtro = busca.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  const exibidas = linhas.filter(({ v }) => !filtro || `${v.placa} ${v.marca} ${v.modelo}`.toUpperCase().replace(/-/g, '').includes(filtro.replace(/ /g, '')) || v.modelo.toUpperCase().includes(filtro));
  const pedido = params.get('id');
  const selecionado = pedido && linhas.some((l) => l.v.id === pedido) ? pedido : grande ? linhas[0]?.v.id ?? null : null;
  const escolher = (id: string) => setParams(id === pedido && !grande ? {} : { id }, { replace: true });

  return (
    <>
      <CabecalhoPagina titulo="Veículo 360" subtitulo="Toque em uma placa para ver tudo sobre o veículo no mês" icone={<Gauge className="h-5 w-5" />} cor="#3d8bf0" />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!dados && !erro && <Carregando />}
      {dados && (
        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-painel p-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <label className="relative mb-2 block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="campo pl-9" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar placa ou modelo" />
            </label>
            <div className="mb-1 text-[11px] font-bold tracking-wider text-slate-500 uppercase">{exibidas.length} veículo(s) ativo(s)</div>
            {exibidas.length === 0 && <p className="p-3 text-sm text-slate-500">Nenhum veículo encontrado.</p>}
            <ul className="space-y-1.5" role="list">
              {exibidas.map(({ v, gasto, km, sinal }) => {
                const ativo = v.id === selecionado;
                return (
                  <li key={v.id}>
                    <button type="button" onClick={() => escolher(v.id)} aria-expanded={ativo}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${ativo ? 'border-nuzda-500 bg-[#123667]' : 'border-slate-200 bg-painel-2 hover:border-nuzda-500'}`}>
                      <i className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR_SINAL[sinal] ?? COR_SINAL.cinza}`} title={`Checklist da semana: ${SINAL_CHECKLIST[sinal] ?? sinal}`} />
                      <span className="min-w-0 flex-1">
                        <b className="block font-extrabold tracking-wide text-slate-900">{exibirPlaca(v.placa)}</b>
                        <span className="block truncate text-xs text-slate-500">{v.marca} {v.modelo}</span>
                      </span>
                      <span className="text-right text-xs">
                        <b className="block text-slate-900">{formatarMoeda(gasto)}</b>
                        <span className="text-slate-500">{km == null ? '— km' : formatarKm(km)}</span>
                      </span>
                      {grande ? <ChevronRight className="h-4 w-4 text-slate-400" /> : <ChevronDown className={`h-4 w-4 text-slate-400 transition ${ativo ? 'rotate-180' : ''}`} />}
                    </button>
                    {!grande && ativo && <div className="mt-2"><Detalhe veiculo={v} dados={dados} /></div>}
                  </li>
                );
              })}
            </ul>
          </aside>
          {grande && (
            <div>{selecionado ? <Detalhe key={selecionado} veiculo={linhas.find((l) => l.v.id === selecionado)!.v} dados={dados} />
              : <Painel titulo="Nenhum veículo"><p className="text-sm text-slate-500">Cadastre veículos para ver o painel.</p></Painel>}</div>
          )}
        </div>
      )}
    </>
  );
}

interface DetalheVeiculo {
  motorista: string | null;
  oleo: { sinaleiro: string; proxima_km: number | null; proxima_data: string | null; km_restante: number | null } | null;
  ultimo: { media_realizada_kml: number | null; media_esperada_kml: number | null; excedente_pct: number | null; data_fim: string; sinaleiro: string } | null;
  abastecimentos: { id: string; data: string; km: number; litros: number; valor_total: number; posto: string | null; comprovante: string | null; origem: string }[];
  checklists: { id: string; numero: number; data: string; nao_conformes: number; criticos: number }[];
  pendencias: { id: string; numero: number; item_descricao: string; critico: boolean; status: string; ultima_ocorrencia: string }[];
  leituras: { data: string; km: number }[];
  seguro: { apolice_id: string | null; seguradora: string | null; vigencia_fim: string | null; dias_restantes: number | null; sinaleiro: string } | null;
}

function Detalhe({ veiculo, dados }: { veiculo: VeiculoResumo; dados: DadosMes }) {
  const [d, setD] = useState<DetalheVeiculo | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    setD(null);
    (async () => {
      const id = veiculo.id;
      const [m, o, u, a, c, p, l, s] = await Promise.all([
        veiculo.motorista_habitual_id ? supabase.from('motoristas').select('nome_completo').eq('id', veiculo.motorista_habitual_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        supabase.from('vw_oleo_situacao').select('sinaleiro, proxima_km, proxima_data, km_restante').eq('veiculo_id', id).maybeSingle(),
        supabase.from('vw_consumo_intervalos').select('media_realizada_kml, media_esperada_kml, excedente_pct, data_fim, sinaleiro').eq('veiculo_id', id)
          .order('data_fim', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('abastecimentos').select('id, data, km, litros, valor_total, posto, comprovante, origem').eq('veiculo_id', id).eq('cancelado', false)
          .gte('data', dados.de).lte('data', dados.ate).order('data', { ascending: false }).order('km', { ascending: false }),
        supabase.from('checklists').select('id, numero, data, nao_conformes, criticos').eq('veiculo_id', id).eq('cancelado', false)
          .gte('data', dados.de).lte('data', dados.ate).order('data', { ascending: false }),
        supabase.from('pendencias').select('id, numero, item_descricao, critico, status, ultima_ocorrencia').eq('veiculo_id', id)
          .in('status', ['aguardando_analise', 'em_analise', 'em_manutencao']).order('ultima_ocorrencia', { ascending: false }),
        supabase.from('vw_leituras_km').select('data, km').eq('veiculo_id', id).lte('data', dados.ate).order('data').order('km').range(0, 9999),
        supabase.from('vw_veiculos_seguro').select('apolice_id, seguradora, vigencia_fim, dias_restantes, sinaleiro').eq('veiculo_id', id).maybeSingle(),
      ]);
      const falha = [m, o, u, a, c, p, l, s].find((r) => r.error);
      if (falha?.error) { setErro(mensagemErro(falha.error)); return; }
      setD({
        motorista: (m.data as { nome_completo: string } | null)?.nome_completo ?? null,
        oleo: o.data as DetalheVeiculo['oleo'], ultimo: u.data as DetalheVeiculo['ultimo'],
        abastecimentos: (a.data ?? []) as DetalheVeiculo['abastecimentos'],
        checklists: (c.data ?? []) as DetalheVeiculo['checklists'],
        pendencias: (p.data ?? []) as DetalheVeiculo['pendencias'],
        leituras: (l.data ?? []) as DetalheVeiculo['leituras'],
        seguro: s.data as DetalheVeiculo['seguro'],
      });
    })();
  }, [veiculo.id, veiculo.motorista_habitual_id, dados.de, dados.ate]);

  const despesas = useMemo(() => dados.despesas.filter((x) => x.veiculo_id === veiculo.id), [dados, veiculo.id]);
  const gasto = despesas.reduce((t, x) => t + x.valor, 0);
  const km = dados.km[veiculo.id];
  const intervalosMes = dados.intervalos.filter((i) => i.veiculo_id === veiculo.id);
  const consumoMes = consumoMedio(intervalosMes);
  const semana = dados.checklist.find((c) => c.veiculo_id === veiculo.id);

  // km por dia: diferença entre a maior leitura do dia e a maior leitura anterior
  const kmDia = useMemo(() => {
    const dias = diasDoPeriodo(dados.de, dados.ate);
    if (!d) return { dias, valores: dias.map(() => 0) };
    const maxDia = new Map<string, number>();
    let base: number | null = null;
    for (const x of d.leituras) {
      if (x.data < dados.de) base = Math.max(base ?? 0, x.km);
      else maxDia.set(x.data, Math.max(maxDia.get(x.data) ?? 0, x.km));
    }
    let anterior = base;
    const valores = dias.map((dia) => {
      const k = maxDia.get(dia);
      if (k == null) return 0;
      const v = anterior == null ? 0 : Math.max(0, k - anterior);
      anterior = Math.max(anterior ?? 0, k);
      return v;
    });
    return { dias, valores };
  }, [d, dados.de, dados.ate]);

  const eventos = useMemo(() => {
    const lista: { data: string; titulo: string; detalhe: string; valor?: number; cor: string }[] = despesas.map((x) => ({
      data: x.data, titulo: CATEGORIAS_DESPESA[x.categoria] ?? x.categoria, detalhe: x.descricao ?? '', valor: x.valor,
      cor: x.categoria === 'combustivel' ? 'bg-nuzda-500' : x.categoria.startsWith('manutencao') ? 'bg-amber-400' : 'bg-violet-400' }));
    for (const c of d?.checklists ?? []) {
      lista.push({ data: c.data, titulo: `Checklist nº ${c.numero}`, cor: c.criticos ? 'bg-red-500' : c.nao_conformes ? 'bg-amber-400' : 'bg-green-500',
        detalhe: c.criticos ? `${c.criticos} item(ns) crítico(s)` : c.nao_conformes ? `${c.nao_conformes} não conforme(s)` : 'Tudo conforme' });
    }
    return lista.sort((a, b) => b.data.localeCompare(a.data));
  }, [despesas, d]);

  const acima = d?.ultimo?.excedente_pct != null && Number(d.ultimo.excedente_pct) > 0;
  const maxKmDia = Math.max(1, ...kmDia.valores);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#123667] to-painel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{STATUS_VEICULO[veiculo.status] ?? veiculo.status}</div>
            <h2 className="text-3xl font-extrabold tracking-wide text-slate-900">{exibirPlaca(veiculo.placa)}</h2>
            <p className="text-sm text-slate-500">{veiculo.marca} {veiculo.modelo}</p>
          </div>
          <Link to={`/veiculos/${veiculo.id}`} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-painel-2 px-3 py-2 text-sm font-semibold text-slate-800 hover:border-nuzda-500">
            Abrir ficha completa <ExternalLink className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Info rotulo="Motorista habitual" valor={d ? d.motorista ?? 'Não definido' : '…'} />
          <Info rotulo="Hodômetro" valor={formatarKm(veiculo.km_atual)} />
          <Info rotulo="Troca de óleo" valor={!d ? '…' : !d.oleo || d.oleo.sinaleiro === 'cinza' ? 'Sem troca registrada'
            : d.oleo.km_restante != null ? (d.oleo.km_restante <= 0 ? `Vencida há ${formatarKm(-d.oleo.km_restante)}` : `Faltam ${formatarKm(d.oleo.km_restante)}`)
            : d.oleo.proxima_data ? `Até ${formatarData(d.oleo.proxima_data)}` : '—'}
            cor={d?.oleo?.sinaleiro} />
          <Info rotulo="Seguro" valor={!d ? '…' : !d.seguro?.apolice_id ? 'Sem seguro vigente'
            : <Link to={`/seguros/${d.seguro.apolice_id}`} className="hover:underline">{d.seguro.seguradora} · até {formatarData(d.seguro.vigencia_fim)}</Link>}
            cor={!d ? undefined : !d.seguro?.apolice_id ? 'vermelho' : d.seguro.sinaleiro} />
        </div>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi titulo="Gasto no mês" valor={formatarMoeda(gasto)} dica={km && gasto ? `${formatarMoeda(gasto / km)} por km` : `${despesas.length} lançamento(s)`} />
        <Kpi titulo="Km no mês" valor={km == null ? '—' : formatarDecimal(km, 0)} unidade={km == null ? undefined : 'km'} dica={km == null ? 'Leituras insuficientes' : 'Pelas leituras de km'} />
        <Kpi titulo="Consumo" valor={consumoMes == null ? '—' : formatarDecimal(consumoMes, 2)} unidade={consumoMes == null ? undefined : 'km/L'}
          dica={d?.ultimo?.media_esperada_kml ? `Meta ${formatarDecimal(d.ultimo.media_esperada_kml, 1)} km/L` : 'Sem meta ou sem tanque cheio'}
          cor={acima ? 'vermelho' : d?.ultimo?.sinaleiro === 'verde' ? 'verde' : undefined} />
        <Kpi titulo="Checklist da semana" valor={semana ? (SINAL_CHECKLIST[semana.sinaleiro] ?? semana.sinaleiro) : '—'}
          dica={semana?.ultima_data ? `Último: ${formatarData(semana.ultima_data)}` : 'Nenhum envio nesta semana'}
          cor={semana?.sinaleiro === 'verde' ? 'verde' : semana?.sinaleiro === 'vermelho' ? 'vermelho' : semana?.sinaleiro === 'amarelo' ? 'amarelo' : undefined} />
      </div>

      {acima && d?.ultimo && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>Consumo acima da meta no último intervalo de tanque cheio (até {formatarData(d.ultimo.data_fim)}):
            {' '}{formatarDecimal(d.ultimo.media_realizada_kml, 2)} km/L contra meta de {formatarDecimal(d.ultimo.media_esperada_kml, 2)} km/L (+{formatarDecimal(d.ultimo.excedente_pct, 1)}%).</span>
        </div>
      )}

      {!d ? <Carregando /> : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <Painel titulo="Linha do tempo do mês" descricao="Despesas e checklists lançados">
              {eventos.length === 0 ? <p className="text-sm text-slate-500">Nada lançado neste mês.</p> : (
                <ol className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {eventos.map((e, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="w-12 shrink-0 text-xs font-semibold text-slate-500">{formatarData(e.data).slice(0, 5)}</span>
                      <i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.cor}`} />
                      <span className="min-w-0 flex-1"><b className="text-slate-900">{e.titulo}</b> <span className="text-slate-500">{e.detalhe}</span></span>
                      {e.valor != null && <b className="whitespace-nowrap text-slate-900">{formatarMoeda(e.valor)}</b>}
                    </li>
                  ))}
                </ol>
              )}
            </Painel>
            <Painel titulo="Km por dia" descricao="Diferença entre as leituras de km do mês">
              <div className="flex h-40 items-end gap-[3px] border-b border-slate-200">
                {kmDia.valores.map((v, i) => (
                  <div key={i} title={`${formatarData(kmDia.dias[i])}: ${formatarKm(v)}`} className="flex-1 rounded-t bg-gradient-to-b from-[#3d8bf0] to-[#1f5fb8]"
                    style={{ height: `${v ? Math.max(3, (v / maxKmDia) * 95) : 0}%` }} />
                ))}
              </div>
              <div className="mt-1 flex gap-[3px] text-[10px] text-slate-500">
                {kmDia.dias.map((dia, i) => <span key={dia} className="flex-1 text-center">{kmDia.dias.length > 16 && i % 2 ? '' : dia.slice(8)}</span>)}
              </div>
              <p className="mt-2 text-xs text-slate-500">Os dias sem leitura ficam em branco; a distância aparece no dia da leitura seguinte.</p>
            </Painel>
          </div>

          <Painel titulo="Abastecimentos do mês" descricao={`${d.abastecimentos.length} abastecimento(s) · ${formatarLitros(d.abastecimentos.reduce((t, x) => t + Number(x.litros), 0))}`}>
            {d.abastecimentos.length === 0 ? <p className="text-sm text-slate-500">Nenhum abastecimento neste mês.</p> : (
              <div className="overflow-x-auto">
                <table className="tabela">
                  <thead><tr><th>Data</th><th className="text-right">Km</th><th className="text-right">Litros</th><th className="text-right">Valor</th><th>Posto</th><th>Comprovante</th></tr></thead>
                  <tbody>
                    {d.abastecimentos.map((x) => (
                      <tr key={x.id}>
                        <td>{formatarData(x.data)}</td><td className="text-right">{formatarKm(x.km)}</td>
                        <td className="text-right">{formatarLitros(Number(x.litros))}</td><td className="text-right">{formatarMoeda(Number(x.valor_total))}</td>
                        <td>{x.posto ?? '—'}{x.origem === 'link_motorista' && <span className="ml-1 text-xs text-slate-500">(link)</span>}</td>
                        <td>{x.comprovante ? <BotaoComprovante caminho={x.comprovante} /> : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Painel>

          <Painel titulo="Pendências abertas do checklist" acoes={<Link to="/checklists?aba=pendencias" className="text-xs font-semibold text-nuzda-700 hover:text-nuzda-900">Tratar pendências</Link>}>
            {d.pendencias.length === 0 ? <p className="text-sm text-slate-500">Nenhuma pendência aberta.</p> : (
              <ul className="space-y-1.5">
                {d.pendencias.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-painel-2 px-3 py-2 text-sm">
                    <i className={`h-2.5 w-2.5 shrink-0 rounded-full ${p.critico ? 'bg-red-500' : 'bg-amber-400'}`} />
                    <span className="min-w-0 flex-1 text-slate-800">{p.item_descricao}</span>
                    <span className="text-xs text-slate-500">{STATUS_PENDENCIA[p.status]} · {formatarData(p.ultima_ocorrencia)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Painel>
        </>
      )}
    </div>
  );
}

function Info({ rotulo, valor, cor }: { rotulo: string; valor: ReactNode; cor?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-painel/70 px-3 py-2">
      <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{rotulo}</div>
      <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
        {cor && <i className={`h-2 w-2 shrink-0 rounded-full ${COR_SINAL[cor] ?? COR_SINAL.cinza}`} />}{valor}
      </div>
    </div>
  );
}
