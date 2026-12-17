// Ficha da apólice: dados, veículos e coberturas, parcelas, PDFs (com conferência), propostas e histórico.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Ban, ChevronDown, FilePlus2, FileText, GitCompare, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { enviarPdfSeguro, linkArquivo } from '../../lib/fotos';
import { decimalParaCampo, formatarData, formatarDataHora, formatarDecimal, formatarKm, formatarMoeda, hojeBrasilia, lerDecimal } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { useAuth } from '../../lib/auth';
import { FORMAS_PAGAMENTO, STATUS_APOLICE, STATUS_PROPOSTA, TEXTO_SINAL_SEGURO, TIPOS_SEGURO, variacao, type SinalSeguro } from '../../lib/seguros';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, ItemDado, Modal, Selo, Sinaleiro } from '../../componentes/ui';
import { CampoMotivo, SemRegistros } from '../../componentes/lancamentos';
import { ModalJustificativa } from '../../componentes/ModalJustificativa';
import { HistoricoAlteracoes } from '../../componentes/HistoricoAlteracoes';
import { useNotificar } from '../../componentes/notificacoes';
import { FormApolice, type Apolice } from './FormApolice';
import { EditorCoberturas } from './EditorCoberturas';
import { Conferencia, type ArquivoApolice } from './Conferencia';
import { FormProposta } from './FormProposta';

interface VeiculoApolice { id: string; veiculo_id: string; valor_segurado: number | null; fipe_codigo: string | null; fipe_percentual: number | null;
  guincho_km: number | null; observacoes: string | null; versao: number; veiculos: { placa: string; marca: string; modelo: string } }
interface Parcela { id: string; numero: number; vencimento: string | null; valor: number; data_pagamento: string | null; valor_pago: number | null; versao: number }
interface Proposta { id: string; seguradora: string; corretora: string | null; premio_total: number | null; vigencia_inicio: string | null; vigencia_fim: string | null;
  status: string; criado_em: string; apolice_gerada_id: string | null }
interface Situacao { sinaleiro: SinalSeguro; dias_restantes: number; observacao_situacao: string | null; total_pago: number }

export function ApoliceDetalhe() {
  const { id } = useParams();
  const navegar = useNavigate();
  const notificar = useNotificar();
  const { pode } = useAuth();
  const [a, setA] = useState<Apolice | null>(null);
  const [sit, setSit] = useState<Situacao | null>(null);
  const [veiculos, setVeiculos] = useState<VeiculoApolice[]>([]);
  const [parcelas, setParcelas] = useState<Parcela[]>([]);
  const [arquivos, setArquivos] = useState<ArquivoApolice[]>([]);
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [proxima, setProxima] = useState<{ id: string; numero: string } | null>(null);
  const [erro, setErro] = useState('');
  const [modal, setModal] = useState<'corrigir' | 'renovar' | 'cancelar' | 'veiculo' | 'proposta' | null>(null);
  const [editVeiculo, setEditVeiculo] = useState<VeiculoApolice | null>(null);
  const [removerVeiculo, setRemoverVeiculo] = useState<VeiculoApolice | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [conferir, setConferir] = useState<ArquivoApolice | null>(null);
  const [enviando, setEnviando] = useState(false);
  const entradaPdf = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const [ap, s, v, p, f, pr, nx] = await Promise.all([
      supabase.from('apolices').select('*').eq('id', id!).maybeSingle(),
      supabase.from('vw_apolices_situacao').select('sinaleiro, dias_restantes, observacao_situacao, total_pago').eq('id', id!).maybeSingle(),
      supabase.from('apolice_veiculos').select('id, veiculo_id, valor_segurado, fipe_codigo, fipe_percentual, guincho_km, observacoes, versao, veiculos(placa, marca, modelo)')
        .eq('apolice_id', id!).eq('ativo', true),
      supabase.from('apolice_parcelas').select('id, numero, vencimento, valor, data_pagamento, valor_pago, versao').eq('apolice_id', id!).eq('cancelado', false).order('numero'),
      supabase.from('apolice_arquivos').select('id, caminho, nome_original, status, versao, criado_em, conferido_em').eq('apolice_id', id!).order('criado_em', { ascending: false }),
      supabase.from('propostas_seguro').select('id, seguradora, corretora, premio_total, vigencia_inicio, vigencia_fim, status, criado_em, apolice_gerada_id')
        .eq('apolice_id', id!).order('criado_em', { ascending: false }),
      supabase.from('apolices').select('id, numero').eq('apolice_anterior_id', id!).maybeSingle(),
    ]);
    const falha = [ap, s, v, p, f, pr].find((r) => r.error);
    if (falha?.error) { setErro(mensagemErro(falha.error)); return; }
    if (!ap.data) { setErro('Apólice não encontrada.'); return; }
    setA(ap.data as Apolice); setSit(s.data as Situacao);
    setVeiculos(((v.data ?? []) as unknown as VeiculoApolice[]).sort((x, y) => x.veiculos.placa.localeCompare(y.veiculos.placa)));
    setParcelas((p.data ?? []) as Parcela[]); setArquivos((f.data ?? []) as ArquivoApolice[]);
    setPropostas((pr.data ?? []) as Proposta[]); setProxima(nx.data as typeof proxima);
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);

  async function anexarPdf(arquivo: File | undefined) {
    if (!arquivo || !a) return;
    setEnviando(true);
    try {
      const caminho = await enviarPdfSeguro('a', arquivo);
      const { data, error } = await supabase.from('apolice_arquivos')
        .insert({ apolice_id: a.id, caminho, nome_original: arquivo.name.slice(0, 200), tamanho_bytes: arquivo.size })
        .select('id, caminho, nome_original, status, versao, criado_em, conferido_em').single();
      if (error) throw error;
      notificar('sucesso', 'PDF anexado. Confira as informações antes de atualizar o cadastro.');
      await carregar();
      setConferir(data as ArquivoApolice);
    } catch (e) { notificar('erro', mensagemErro(e)); }
    finally { setEnviando(false); if (entradaPdf.current) entradaPdf.current.value = ''; }
  }

  async function abrirArquivo(caminho: string) {
    try { window.open(await linkArquivo('seguros', caminho), '_blank', 'noopener'); }
    catch (e) { notificar('erro', mensagemErro(e)); }
  }

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!a || !sit) return <Carregando />;
  const vigente = a.status === 'vigente';
  const editavel = a.status === 'vigente';
  const parcelasEditaveis = a.status !== 'cancelada';
  const somaParcelas = parcelas.reduce((t, x) => t + Number(x.valor), 0);

  return (
    <>
      <Link to="/seguros?aba=apolices" className="mb-3 inline-flex items-center gap-1 text-sm text-nuzda-700 hover:text-nuzda-900"><ArrowLeft className="h-4 w-4" />Seguros</Link>
      <CabecalhoPagina titulo={`Apólice ${a.numero}`} subtitulo={`${a.seguradora} · ${TIPOS_SEGURO[a.tipo]}`} icone={<ShieldCheck className="h-5 w-5" />} cor="#7C3AED"
        acoes={vigente && <>
          {vigente && <Botao variante="secundario" icone={<Pencil className="h-4 w-4" />} onClick={() => setModal('corrigir')}>Corrigir dados</Botao>}
          {vigente && <Botao variante="secundario" icone={<GitCompare className="h-4 w-4" />} onClick={() => setModal('proposta')}>Nova proposta</Botao>}
          {vigente && <Botao icone={<RefreshCw className="h-4 w-4" />} onClick={() => setModal('renovar')}>Renovar</Botao>}
          {vigente && <Botao variante="secundario" icone={<Ban className="h-4 w-4" />} onClick={() => setModal('cancelar')}>Cancelar apólice</Botao>}
        </>} />

      {a.status === 'renovada' && <div className="mb-4"><Aviso>Apólice renovada: dados, veículos e coberturas ficam como estavam (histórico). Só as parcelas ainda podem receber pagamento.</Aviso></div>}
      <section className="cartao p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Selo cor={a.status === 'vigente' ? 'azul' : a.status === 'renovada' ? 'cinza' : 'vermelho'}>{STATUS_APOLICE[a.status]}</Selo>
          {vigente && <Sinaleiro cor={sit.sinaleiro} texto={sit.observacao_situacao ?? (sit.dias_restantes > 0 ? `${TEXTO_SINAL_SEGURO[sit.sinaleiro]} · faltam ${sit.dias_restantes} dia(s)` : TEXTO_SINAL_SEGURO[sit.sinaleiro])} />}
          {a.apolice_anterior_id && <Link className="text-sm text-nuzda-700 hover:underline" to={`/seguros/${a.apolice_anterior_id}`}>Ver apólice anterior</Link>}
          {proxima && <Link className="text-sm text-nuzda-700 hover:underline" to={`/seguros/${proxima.id}`}>Renovada pela apólice {proxima.numero}</Link>}
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <ItemDado rotulo="Vigência" valor={`${formatarData(a.vigencia_inicio)} a ${formatarData(a.vigencia_fim)}`} />
          <ItemDado rotulo="Corretora" valor={a.corretora} />
          <ItemDado rotulo="Contato da corretora" valor={a.corretora_contato} />
          <ItemDado rotulo="Forma de pagamento" valor={a.forma_pagamento ? `${FORMAS_PAGAMENTO[a.forma_pagamento]} · ${a.parcelas}x` : `${a.parcelas}x`} />
          <ItemDado rotulo="Prêmio total contratado" valor={formatarMoeda(a.premio_total)} />
          <ItemDado rotulo="Pago até agora" valor={formatarMoeda(sit.total_pago)} />
          <ItemDado rotulo="Valor segurado total" valor={a.valor_segurado != null ? formatarMoeda(a.valor_segurado) : null} />
          <ItemDado rotulo="Veículos vinculados" valor={veiculos.length} />
          {a.observacoes && <div className="sm:col-span-2 lg:col-span-4"><ItemDado rotulo="Observações" valor={a.observacoes} /></div>}
        </dl>
      </section>

      <section className="cartao mt-5 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Veículos, coberturas e franquias</h2>
          {editavel && <Botao variante="secundario" className="px-3 py-1.5" icone={<Plus className="h-4 w-4" />} onClick={() => { setEditVeiculo(null); setModal('veiculo'); }}>Incluir veículo</Botao>}
        </div>
        {a.tipo !== 'veicular' && <div className="mb-3"><Aviso>{TIPOS_SEGURO[a.tipo]}: as coberturas são lançadas como “outra cobertura”, separadas do seguro veicular.</Aviso></div>}
        {veiculos.length === 0 ? <p className="text-sm text-slate-500">Nenhum veículo vinculado.</p> : (
          <ul className="space-y-2">
            {veiculos.map((v) => (
              <li key={v.id} className="rounded-xl border border-slate-200 bg-painel-2">
                <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setAberto(aberto === v.id ? null : v.id)} aria-expanded={aberto === v.id}>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${aberto === v.id ? 'rotate-180' : ''}`} />
                    <b className="text-slate-900">{exibirPlaca(v.veiculos.placa)}</b>
                    <span className="truncate text-sm text-slate-500">{v.veiculos.marca} {v.veiculos.modelo}</span>
                  </button>
                  <span className="text-sm text-slate-700">{v.valor_segurado != null ? formatarMoeda(v.valor_segurado) : 'Valor segurado não informado'}
                    {v.fipe_percentual != null && <span className="text-slate-500"> · {formatarDecimal(v.fipe_percentual, 0)}% FIPE</span>}
                    {v.guincho_km != null && <span className="text-slate-500"> · guincho {formatarKm(v.guincho_km)}</span>}</span>
                  {editavel && <div className="flex gap-1">
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Corrigir dados do veículo" aria-label={`Corrigir dados do veículo ${v.veiculos.placa}`}
                      onClick={() => { setEditVeiculo(v); setModal('veiculo'); }}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-red-500 hover:bg-red-50" title="Tirar da apólice" aria-label={`Tirar ${v.veiculos.placa} da apólice`}
                      onClick={() => setRemoverVeiculo(v)}><Trash2 className="h-4 w-4" /></button>
                  </div>}
                </div>
                {aberto === v.id && <div className="border-t border-slate-200 p-3">
                  <EditorCoberturas tabela="apolice_coberturas" filtro={{ apolice_veiculo_id: v.id }} novo={{ apolice_veiculo_id: v.id }} somenteLeitura={!editavel} />
                </div>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Parcelas parcelas={parcelas} premio={a.premio_total} somaParcelas={somaParcelas} editavel={parcelasEditaveis} aoMudar={carregar} />

      <section className="cartao mt-5 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Apólice em PDF</h2>
          {editavel && <>
            <input ref={entradaPdf} type="file" accept="application/pdf" className="hidden" aria-label="Arquivo PDF da apólice" onChange={(e) => anexarPdf(e.target.files?.[0])} />
            <Botao variante="secundario" className="px-3 py-1.5" carregando={enviando} icone={<FilePlus2 className="h-4 w-4" />} onClick={() => entradaPdf.current?.click()}>
              {arquivos.length ? 'Anexar nova versão' : 'Anexar PDF'}</Botao>
          </>}
        </div>
        {arquivos.length === 0 ? <p className="text-sm text-slate-500">Nenhum PDF anexado. A leitura automática do PDF é opcional: o cadastro funciona sem ela.</p> : (
          <ul className="space-y-1.5">
            {arquivos.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-painel-2 px-3 py-2 text-sm">
                <FileText className="h-4 w-4 text-slate-500" />
                <button className="font-medium text-nuzda-700 hover:underline" onClick={() => abrirArquivo(f.caminho)}>{f.nome_original ?? 'apólice.pdf'}</button>
                <span className="text-slate-500">{formatarDataHora(f.criado_em)}</span>
                <Selo cor={f.status === 'conferido' ? 'verde' : f.status === 'descartado' ? 'cinza' : 'amarelo'}>
                  {f.status === 'conferido' ? 'Conferido' : f.status === 'descartado' ? 'Descartado' : 'Aguardando conferência'}</Selo>
                <span className="ml-auto">{f.status === 'em_conferencia' && editavel
                  ? <Botao className="px-3 py-1" onClick={() => setConferir(f)}>Conferir</Botao>
                  : f.status === 'conferido' && <Botao variante="secundario" className="px-3 py-1" onClick={() => setConferir(f)}>Ver leitura</Botao>}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao mt-5 p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Propostas de renovação</h2>
        {propostas.length === 0 ? <p className="text-sm text-slate-500">Nenhuma proposta. Use “Nova proposta” para comparar lado a lado com esta apólice.</p> : (
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Seguradora</th><th>Vigência</th><th className="text-right">Prêmio</th><th className="text-right">Diferença</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {propostas.map((p) => {
                  const d = variacao(a.premio_total, p.premio_total);
                  return (
                    <tr key={p.id}>
                      <td>{p.seguradora}{p.corretora && <span className="block text-xs text-slate-500">{p.corretora}</span>}</td>
                      <td>{p.vigencia_inicio ? `${formatarData(p.vigencia_inicio)} a ${formatarData(p.vigencia_fim)}` : '—'}</td>
                      <td className="text-right">{p.premio_total != null ? formatarMoeda(p.premio_total) : '—'}</td>
                      <td className={`text-right ${d && d.valor > 0 ? 'text-red-600' : d && d.valor < 0 ? 'text-green-600' : ''}`}>
                        {d ? `${d.valor > 0 ? '+' : ''}${formatarMoeda(d.valor)}${d.pct != null ? ` (${d.valor > 0 ? '+' : ''}${formatarDecimal(d.pct, 1)}%)` : ''}` : '—'}</td>
                      <td><Selo cor={p.status === 'aceita' ? 'verde' : p.status === 'recusada' ? 'cinza' : 'amarelo'}>{STATUS_PROPOSTA[p.status]}</Selo></td>
                      <td><Link to={`/seguros/${a.id}/propostas/${p.id}`} className="font-semibold text-nuzda-700 hover:underline">Comparar</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {pode('administradora') && <section className="cartao mt-5 p-5"><HistoricoAlteracoes key={a.versao} tabela="apolices" registroId={a.id} /></section>}

      {modal === 'corrigir' && <FormApolice atual={a} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); carregar(); }} />}
      {modal === 'renovar' && <FormApolice atual={a} renovar aoFechar={() => setModal(null)} aoSalvar={(novo) => { setModal(null); navegar(`/seguros/${novo}`); }} />}
      {modal === 'proposta' && <FormProposta apolice={a} aoFechar={() => setModal(null)} aoSalvar={(p) => { setModal(null); navegar(`/seguros/${a.id}/propostas/${p}`); }} />}
      {modal === 'veiculo' && <FormVeiculoApolice apoliceId={a.id} atual={editVeiculo} jaVinculados={veiculos.map((v) => v.veiculo_id)}
        aoFechar={() => setModal(null)} aoSalvar={(novoId) => { setModal(null); if (novoId) setAberto(novoId); carregar(); }} />}
      <ModalJustificativa titulo="Cancelar apólice" aberto={modal === 'cancelar'} aoFechar={() => setModal(null)} textoBotao="Cancelar apólice" perigo
        aoConfirmar={async (j) => {
          const { data, error } = await supabase.from('apolices').update({ status: 'cancelada', motivo_alteracao: j }).eq('id', a.id).eq('versao', a.versao).select('id');
          if (error) return mensagemErro(error);
          if (!data?.length) return 'A apólice foi alterada por outra pessoa. Recarregue a página.';
          notificar('sucesso', 'Apólice cancelada. Ela continua no histórico.'); carregar(); return null;
        }}>
        <Aviso tipo="alerta">A apólice não é apagada: fica cancelada, sai dos alertas e o histórico é preservado.</Aviso>
      </ModalJustificativa>
      <ModalJustificativa titulo={`Tirar ${removerVeiculo ? exibirPlaca(removerVeiculo.veiculos.placa) : ''} da apólice`} aberto={!!removerVeiculo}
        aoFechar={() => setRemoverVeiculo(null)} textoBotao="Tirar da apólice" perigo
        aoConfirmar={async (j) => {
          const { data, error } = await supabase.from('apolice_veiculos').update({ ativo: false, motivo_alteracao: j })
            .eq('id', removerVeiculo!.id).eq('versao', removerVeiculo!.versao).select('id');
          if (error) return mensagemErro(error);
          if (!data?.length) return 'Outra pessoa alterou este veículo. Recarregue a página.';
          notificar('sucesso', 'Veículo retirado da apólice. O histórico continua guardado.'); carregar(); return null;
        }} />
      {conferir && <Conferencia apolice={a} arquivo={conferir} veiculosVinculados={veiculos.map((v) => v.veiculo_id)}
        aoFechar={() => setConferir(null)} aoSalvar={() => { setConferir(null); carregar(); }} />}
    </>
  );
}

function FormVeiculoApolice({ apoliceId, atual, jaVinculados, aoFechar, aoSalvar }: {
  apoliceId: string; atual: VeiculoApolice | null; jaVinculados: string[]; aoFechar: () => void; aoSalvar: (novoId?: string) => void;
}) {
  const notificar = useNotificar();
  const [frota, setFrota] = useState<{ id: string; placa: string; marca: string; modelo: string }[]>([]);
  const [f, setF] = useState({
    veiculo_id: atual?.veiculo_id ?? '', valor_segurado: decimalParaCampo(atual?.valor_segurado), fipe_codigo: atual?.fipe_codigo ?? '',
    fipe_percentual: decimalParaCampo(atual?.fipe_percentual), guincho_km: atual?.guincho_km != null ? String(atual.guincho_km) : '', observacoes: atual?.observacoes ?? '',
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    supabase.from('veiculos').select('id, placa, marca, modelo').neq('status', 'inativo').order('placa').then(({ data }) => setFrota(data ?? []));
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function salvar() {
    const valor = lerDecimal(f.valor_segurado), pct = lerDecimal(f.fipe_percentual);
    const km = f.guincho_km.trim() ? Number(f.guincho_km) : null;
    if (!atual && !f.veiculo_id) { setErro('Escolha a placa.'); return; }
    if (Number.isNaN(valor) || (valor ?? 0) < 0) { setErro('Valor segurado inválido.'); return; }
    if (Number.isNaN(pct) || (pct ?? 0) < 0 || (pct ?? 0) > 200) { setErro('Percentual da FIPE deve ficar entre 0 e 200.'); return; }
    if (km != null && (!Number.isInteger(km) || km < 0)) { setErro('Quilometragem do guincho inválida.'); return; }
    setSalvando(true);
    const dados = { valor_segurado: valor, fipe_codigo: f.fipe_codigo.trim() || null, fipe_percentual: pct, guincho_km: km, observacoes: f.observacoes.trim() || null };
    const r = atual
      ? await supabase.from('apolice_veiculos').update(dados).eq('id', atual.id).eq('versao', atual.versao).select('id')
      : await supabase.from('apolice_veiculos').insert({ ...dados, apolice_id: apoliceId, veiculo_id: f.veiculo_id }).select('id');
    setSalvando(false);
    if (r.error) { setErro(mensagemErro(r.error)); return; }
    if (!r.data?.length) { setErro('Outra pessoa alterou este veículo. Recarregue a página.'); return; }
    notificar('sucesso', atual ? 'Dados do veículo corrigidos.' : 'Veículo incluído. Agora preencha as coberturas.');
    aoSalvar(atual ? undefined : r.data[0].id);
  }

  return (
    <Modal titulo={atual ? `Veículo ${exibirPlaca(atual.veiculos.placa)} na apólice` : 'Incluir veículo na apólice'} aberto aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        {!atual && <Campo rotulo="Placa" obrigatorio className="sm:col-span-2">
          <select className="campo" value={f.veiculo_id} onChange={set('veiculo_id')}>
            <option value="">Selecione</option>
            {frota.filter((v) => !jaVinculados.includes(v.id)).map((v) => <option key={v.id} value={v.id}>{exibirPlaca(v.placa)} — {v.marca} {v.modelo}</option>)}
          </select>
        </Campo>}
        <Campo rotulo="Valor segurado (R$)"><input className="campo" inputMode="decimal" value={f.valor_segurado} onChange={set('valor_segurado')} /></Campo>
        <Campo rotulo="Código FIPE" ajuda="Quando aplicável."><input className="campo" maxLength={20} value={f.fipe_codigo} onChange={set('fipe_codigo')} /></Campo>
        <Campo rotulo="% contratado sobre a FIPE"><input className="campo" inputMode="decimal" value={f.fipe_percentual} onChange={set('fipe_percentual')} /></Campo>
        <Campo rotulo="Quilometragem do guincho (km)"><input className="campo" inputMode="numeric" value={f.guincho_km} onChange={set('guincho_km')} /></Campo>
        <Campo rotulo="Observações" className="sm:col-span-2"><textarea className="campo" rows={2} maxLength={1000} value={f.observacoes} onChange={set('observacoes')} /></Campo>
      </div>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar' : 'Incluir veículo'}</Botao>
      </div>
    </Modal>
  );
}

function Parcelas({ parcelas, premio, somaParcelas, editavel, aoMudar }: {
  parcelas: Parcela[]; premio: number; somaParcelas: number; editavel: boolean; aoMudar: () => void;
}) {
  const notificar = useNotificar();
  const [pagar, setPagar] = useState<Parcela | null>(null);
  const [corrigir, setCorrigir] = useState<Parcela | null>(null);
  const [desfazer, setDesfazer] = useState<Parcela | null>(null);
  const diferenca = Math.round((somaParcelas - Number(premio)) * 100) / 100;
  return (
    <section className="cartao mt-5 p-5">
      <h2 className="mb-1 font-semibold text-slate-900">Parcelas do prêmio</h2>
      <p className="mb-3 text-xs text-slate-500">Só as parcelas pagas entram nas despesas da frota (categoria Seguros). O prêmio total não é somado de novo.</p>
      {diferenca !== 0 && <div className="mb-3"><Aviso tipo="alerta">A soma das parcelas ({formatarMoeda(somaParcelas)}) difere do prêmio total ({formatarMoeda(premio)}) em {formatarMoeda(diferenca)}.</Aviso></div>}
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Parcela</th><th>Vencimento</th><th className="text-right">Valor</th><th>Pagamento</th><th className="text-right">Valor pago</th><th></th></tr></thead>
          <tbody>
            {parcelas.length === 0 && <SemRegistros colunas={6} />}
            {parcelas.map((p) => (
              <tr key={p.id}>
                <td>{p.numero}ª</td><td>{formatarData(p.vencimento)}</td><td className="text-right">{formatarMoeda(p.valor)}</td>
                <td>{p.data_pagamento ? <Selo cor="verde">Paga em {formatarData(p.data_pagamento)}</Selo>
                  : p.vencimento && p.vencimento < hojeBrasilia() ? <Selo cor="vermelho">Em atraso</Selo> : <Selo>A pagar</Selo>}</td>
                <td className="text-right">{p.valor_pago != null ? formatarMoeda(p.valor_pago) : '—'}</td>
                <td className="whitespace-nowrap text-right">{editavel && <>
                  {!p.data_pagamento
                    ? <><Botao variante="secundario" className="px-2.5 py-1" onClick={() => setPagar(p)}>Registrar pagamento</Botao>
                      <button className="ml-1 rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Corrigir parcela ${p.numero}`} title="Corrigir vencimento ou valor" onClick={() => setCorrigir(p)}><Pencil className="h-4 w-4" /></button></>
                    : <button className="text-xs text-slate-500 hover:underline" onClick={() => setDesfazer(p)}>Desfazer pagamento</button>}
                </>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pagar && <ModalParcela parcela={pagar} modo="pagar" aoFechar={() => setPagar(null)} aoSalvar={() => { setPagar(null); aoMudar(); }} />}
      {corrigir && <ModalParcela parcela={corrigir} modo="corrigir" aoFechar={() => setCorrigir(null)} aoSalvar={() => { setCorrigir(null); aoMudar(); }} />}
      <ModalJustificativa titulo="Desfazer pagamento" aberto={!!desfazer} aoFechar={() => setDesfazer(null)} textoBotao="Desfazer pagamento" perigo
        aoConfirmar={async (j) => {
          const { data, error } = await supabase.from('apolice_parcelas').update({ data_pagamento: null, valor_pago: null, motivo_alteracao: j })
            .eq('id', desfazer!.id).eq('versao', desfazer!.versao).select('id');
          if (error) return mensagemErro(error);
          if (!data?.length) return 'Outra pessoa alterou esta parcela. Recarregue a página.';
          notificar('sucesso', 'Pagamento desfeito.'); aoMudar(); return null;
        }} />
    </section>
  );
}

function ModalParcela({ parcela, modo, aoFechar, aoSalvar }: { parcela: Parcela; modo: 'pagar' | 'corrigir'; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [data, setData] = useState(modo === 'pagar' ? hojeBrasilia() : parcela.vencimento ?? '');
  const [valor, setValor] = useState(decimalParaCampo(parcela.valor));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const v = lerDecimal(valor);
    if (v == null || Number.isNaN(v) || v <= 0) { setErro('Informe o valor (maior que zero).'); return; }
    if (modo === 'pagar' && !data) { setErro('Informe a data do pagamento.'); return; }
    if (modo === 'corrigir' && motivo.trim().length < 5) { setErro('Informe o motivo da correção (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const dados = modo === 'pagar' ? { data_pagamento: data, valor_pago: v } : { vencimento: data || null, valor: v, motivo_alteracao: motivo.trim() };
    const r = await supabase.from('apolice_parcelas').update(dados).eq('id', parcela.id).eq('versao', parcela.versao).select('id');
    setSalvando(false);
    if (r.error) { setErro(mensagemErro(r.error)); return; }
    if (!r.data?.length) { setErro('Outra pessoa alterou esta parcela. Recarregue a página.'); return; }
    notificar('sucesso', modo === 'pagar' ? 'Pagamento registrado.' : 'Parcela corrigida.');
    aoSalvar();
  }
  return (
    <Modal titulo={modo === 'pagar' ? `Pagamento da ${parcela.numero}ª parcela` : `Corrigir ${parcela.numero}ª parcela`} aberto aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo={modo === 'pagar' ? 'Data do pagamento' : 'Vencimento'} obrigatorio={modo === 'pagar'}>
          <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} />
        </Campo>
        <Campo rotulo={modo === 'pagar' ? 'Valor pago (R$)' : 'Valor da parcela (R$)'} obrigatorio>
          <input className="campo" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Campo>
        {modo === 'corrigir' && <div className="sm:col-span-2"><CampoMotivo valor={motivo} aoMudar={setMotivo} /></div>}
      </div>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>Salvar</Botao>
      </div>
    </Modal>
  );
}
