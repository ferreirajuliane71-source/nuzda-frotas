import { useCallback, useEffect, useState } from 'react';
import { Ban, Droplet, Pencil, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { decimalParaCampo, formatarData, formatarKm, formatarLitros, formatarMoeda, hojeBrasilia, lerDecimal } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { gravarRegistro, numeroOuZero } from '../../lib/gravar';
import { useVeiculosOpcoes, type OpcaoVeiculo } from '../../lib/opcoes';
import type { CorSinal } from '../../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao, Sinaleiro } from '../../componentes/ui';
import { Abas, CampoMotivo, Exportar, FiltroPeriodo, Indicador, ModalCancelar, SelecaoVeiculo, SemRegistros } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';
import { SelecaoManutencao } from './SelecaoManutencao';

interface Situacao {
  veiculo_id: string; placa: string; marca: string; modelo: string; km_atual: number; troca_id: string | null;
  ultima_data: string | null; ultima_km: number | null; intervalo_km: number | null; intervalo_meses: number | null;
  proxima_km: number | null; proxima_data: string | null; km_restante: number | null; dias_restantes: number | null; sinaleiro: CorSinal;
}

export interface Troca {
  id: string; veiculo_id: string; data: string; km: number; tipo_oleo: string | null; quantidade_l: number | null;
  filtro_oleo: boolean; filtro_combustivel: boolean; filtro_ar: boolean; outros_filtros: string | null; fornecedor: string | null;
  valor_oleo: number; valor_filtros: number; valor_mao_obra: number; valor_total: number; intervalo_km: number | null;
  intervalo_meses: number | null; proxima_km: number | null; proxima_data: string; manutencao_id: string | null;
  observacoes: string | null; cancelado: boolean; versao: number; veiculos?: { placa: string };
}

const TEXTO_OLEO: Record<CorSinal, string> = { verde: 'Em dia', amarelo: 'Próxima da troca', vermelho: 'Vencida', cinza: 'Sem troca registrada' };
type Aba = 'situacao' | 'historico';

export function TrocaOleo() {
  const [aba, setAba] = useState<Aba>('situacao');
  return (
    <>
      <CabecalhoPagina titulo="Troca de óleo" subtitulo="Situação de cada veículo e histórico de trocas"
        icone={<Droplet className="h-5 w-5" />} cor="#D97706" />
      <Abas<Aba> atual={aba} aoMudar={setAba} abas={[['situacao', 'Situação'], ['historico', 'Histórico de trocas']]} />
      {aba === 'situacao' ? <SituacaoOleo /> : <Historico />}
    </>
  );
}

function SituacaoOleo() {
  const [lista, setLista] = useState<Situacao[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    supabase.from('vw_oleo_situacao').select('*').order('placa')
      .then(({ data, error }) => { if (error) setErro(mensagemErro(error)); else setLista(data as Situacao[]); });
  }, []);
  const ordem: Record<CorSinal, number> = { vermelho: 0, amarelo: 1, cinza: 2, verde: 3 };
  const ordenada = [...(lista ?? [])].sort((a, b) => ordem[a.sinaleiro] - ordem[b.sinaleiro] || a.placa.localeCompare(b.placa));
  const conta = (c: CorSinal) => (lista ?? []).filter((s) => s.sinaleiro === c).length;
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Indicador titulo="Vencidas" valor={<span className="text-red-700">{conta('vermelho')}</span>} />
        <Indicador titulo="Próximas da troca" valor={<span className="text-amber-700">{conta('amarelo')}</span>} />
        <Indicador titulo="Em dia" valor={<span className="text-green-700">{conta('verde')}</span>} />
        <Indicador titulo="Sem troca registrada" valor={conta('cinza')} />
      </div>
      <div className="mb-3 flex justify-end">
        <Exportar nome="situacao-troca-de-oleo" linhas={ordenada} colunas={[
          { titulo: 'Placa', valor: (s) => exibirPlaca(s.placa) }, { titulo: 'Veículo', valor: (s) => `${s.marca} ${s.modelo}` },
          { titulo: 'Km atual', valor: (s) => s.km_atual }, { titulo: 'Última troca', valor: (s) => formatarData(s.ultima_data) },
          { titulo: 'Km da última troca', valor: (s) => s.ultima_km }, { titulo: 'Próxima troca (km)', valor: (s) => s.proxima_km },
          { titulo: 'Próxima troca (data)', valor: (s) => formatarData(s.proxima_data) }, { titulo: 'Km restante', valor: (s) => s.km_restante },
          { titulo: 'Dias restantes', valor: (s) => s.dias_restantes }, { titulo: 'Situação', valor: (s) => TEXTO_OLEO[s.sinaleiro] },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Situação</th><th>Placa</th><th className="text-right">Km atual</th><th>Última troca</th><th>Próxima troca</th><th className="text-right">Falta</th></tr></thead>
            <tbody>
              {ordenada.length === 0 && <SemRegistros colunas={6} texto="Nenhum veículo ativo." />}
              {ordenada.map((s) => (
                <tr key={s.veiculo_id}>
                  <td><Sinaleiro cor={s.sinaleiro} texto={TEXTO_OLEO[s.sinaleiro]} /></td>
                  <td className="font-medium">{exibirPlaca(s.placa)}<div className="text-xs text-slate-500">{s.marca} {s.modelo}</div></td>
                  <td className="text-right">{formatarKm(s.km_atual)}</td>
                  <td>{s.ultima_data ? <>{formatarData(s.ultima_data)}<div className="text-xs text-slate-500">{formatarKm(s.ultima_km)}</div></> : '—'}</td>
                  <td>{s.troca_id ? <>{s.proxima_km != null && <div>{formatarKm(s.proxima_km)}</div>}{s.proxima_data && <div className="text-xs text-slate-500">ou {formatarData(s.proxima_data)}</div>}</> : '—'}</td>
                  <td className="text-right">{s.troca_id ? <>
                    {s.km_restante != null && <div className={s.km_restante <= 0 ? 'text-red-700' : ''}>{s.km_restante <= 0 ? `Passou ${formatarKm(-s.km_restante)}` : formatarKm(s.km_restante)}</div>}
                    {s.dias_restantes != null && <div className="text-xs text-slate-500">{s.dias_restantes < 0 ? `Vencida há ${-s.dias_restantes} dia(s)` : `${s.dias_restantes} dia(s)`}</div>}
                  </> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const POR_PAGINA = 50;
function Historico() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ de: `${hojeBrasilia().slice(0, 4)}-01-01`, ate: hojeBrasilia(), veiculo: '', cancelados: false });
  const [lista, setLista] = useState<Troca[] | null>(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<Troca | 'novo' | null>(null);
  const [cancelando, setCancelando] = useState<Troca | null>(null);
  const carregar = useCallback(async () => {
    let q = supabase.from('trocas_oleo').select('*, veiculos(placa)').gte('data', filtro.de).lte('data', filtro.ate)
      .order('data', { ascending: false }).order('km', { ascending: false });
    if (!filtro.cancelados) q = q.eq('cancelado', false);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    const { data, error } = await q.range(0, 4999);
    if (error) setErro(mensagemErro(error)); else { setErro(''); setLista(data as Troca[]); }
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);
  const validos = (lista ?? []).filter((t) => !t.cancelado);
  const total = validos.reduce((s, t) => s + Number(t.valor_total), 0);

  return (
    <>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={filtro.cancelados} onChange={(e) => setFiltro({ ...filtro, cancelados: e.target.checked })} />Mostrar cancelados
        </label>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Indicador titulo="Trocas no período" valor={validos.length} />
        <Indicador titulo="Gasto com trocas de óleo" valor={formatarMoeda(total)} dica="Óleo + filtros + mão de obra" />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Botao className="nao-imprimir" icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')}>Registrar troca de óleo</Botao>
        <Exportar nome={`trocas-de-oleo-${filtro.de}-a-${filtro.ate}`} linhas={validos} colunas={[
          { titulo: 'Data', valor: (t) => formatarData(t.data) }, { titulo: 'Placa', valor: (t) => exibirPlaca(t.veiculos?.placa ?? '') },
          { titulo: 'Km', valor: (t) => t.km }, { titulo: 'Óleo', valor: (t) => t.tipo_oleo }, { titulo: 'Litros', valor: (t) => t.quantidade_l },
          { titulo: 'Filtros', valor: (t) => filtros(t) }, { titulo: 'Fornecedor', valor: (t) => t.fornecedor },
          { titulo: 'Valor óleo', valor: (t) => Number(t.valor_oleo) }, { titulo: 'Valor filtros', valor: (t) => Number(t.valor_filtros) },
          { titulo: 'Mão de obra', valor: (t) => Number(t.valor_mao_obra) }, { titulo: 'Total', valor: (t) => Number(t.valor_total) },
          { titulo: 'Próxima (km)', valor: (t) => t.proxima_km }, { titulo: 'Próxima (data)', valor: (t) => (t.intervalo_meses ? formatarData(t.proxima_data) : '') },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Placa</th><th className="text-right">Km</th><th>Óleo e filtros</th><th>Fornecedor</th>
              <th className="text-right">Total</th><th>Próxima troca</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={8} />}
              {lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((t) => (
                <tr key={t.id} className={t.cancelado ? 'text-slate-400 line-through' : ''}>
                  <td>{formatarData(t.data)}</td>
                  <td className="font-medium">{exibirPlaca(t.veiculos?.placa ?? '')}</td>
                  <td className="text-right">{formatarKm(t.km)}</td>
                  <td>{t.tipo_oleo ?? '—'}{t.quantidade_l ? ` · ${formatarLitros(Number(t.quantidade_l))}` : ''}<div className="text-xs text-slate-500">{filtros(t) || 'Sem filtros'}</div></td>
                  <td>{t.fornecedor ?? '—'}</td>
                  <td className="text-right">{formatarMoeda(Number(t.valor_total))}</td>
                  <td>{t.proxima_km != null && <div>{formatarKm(t.proxima_km)}</div>}{t.intervalo_meses && <div className="text-xs text-slate-500">{formatarData(t.proxima_data)}</div>}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">{!t.cancelado && <>
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Corrigir" onClick={() => setEditando(t)}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar lançamento" onClick={() => setCancelando(t)}><Ban className="h-4 w-4" /></button>
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}
      {editando && <FormTroca atual={editando === 'novo' ? null : editando} veiculos={veiculos}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
      {cancelando && <ModalCancelar tabela="trocas_oleo" registro={cancelando} titulo="Cancelar troca de óleo"
        aoFechar={() => setCancelando(null)} aoSalvar={() => { setCancelando(null); carregar(); }} />}
    </>
  );
}

function filtros(t: Troca) {
  return [t.filtro_oleo && 'óleo', t.filtro_combustivel && 'combustível', t.filtro_ar && 'ar', t.outros_filtros]
    .filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
}

function FormTroca({ atual, veiculos, aoFechar, aoSalvar }:
  { atual: Troca | null; veiculos: OpcaoVeiculo[]; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [f, setF] = useState({
    veiculo_id: atual?.veiculo_id ?? '', data: atual?.data ?? hojeBrasilia(), km: atual ? String(atual.km) : '',
    tipo_oleo: atual?.tipo_oleo ?? '', quantidade_l: decimalParaCampo(atual?.quantidade_l),
    filtro_oleo: atual?.filtro_oleo ?? true, filtro_combustivel: atual?.filtro_combustivel ?? false, filtro_ar: atual?.filtro_ar ?? false,
    outros_filtros: atual?.outros_filtros ?? '', fornecedor: atual?.fornecedor ?? '',
    valor_oleo: decimalParaCampo(atual?.valor_oleo), valor_filtros: decimalParaCampo(atual?.valor_filtros),
    valor_mao_obra: decimalParaCampo(atual?.valor_mao_obra), intervalo_km: atual?.intervalo_km ? String(atual.intervalo_km) : '',
    intervalo_meses: atual?.intervalo_meses ? String(atual.intervalo_meses) : '', manutencao_id: atual?.manutencao_id ?? '',
    observacoes: atual?.observacoes ?? '', motivo: '',
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const veiculo = veiculos.find((v) => v.id === f.veiculo_id);
  const valores = [f.valor_oleo, f.valor_filtros, f.valor_mao_obra].map(lerDecimal);
  const total = valores.reduce<number>((s, v) => s + numeroOuZero(v), 0);

  function escolherVeiculo(id: string) {
    const v = veiculos.find((x) => x.id === id);
    setF({ ...f, veiculo_id: id, manutencao_id: '',
      intervalo_km: f.intervalo_km || (v?.oleo_intervalo_km ? String(v.oleo_intervalo_km) : ''),
      intervalo_meses: f.intervalo_meses || (v?.oleo_intervalo_meses ? String(v.oleo_intervalo_meses) : '') });
  }

  async function salvar() {
    const e: Record<string, string> = {};
    const km = Number(f.km);
    const ikm = f.intervalo_km ? Number(f.intervalo_km) : null;
    const imes = f.intervalo_meses ? Number(f.intervalo_meses) : null;
    const qtd = lerDecimal(f.quantidade_l);
    if (!f.veiculo_id) e.veiculo_id = 'Escolha a placa.';
    if (!f.data) e.data = 'Informe a data.'; else if (f.data > hojeBrasilia()) e.data = 'A data não pode ser futura.';
    if (!f.km || !Number.isInteger(km)) e.km = 'Informe a quilometragem da troca.';
    if (qtd != null && (Number.isNaN(qtd) || qtd <= 0)) e.quantidade_l = 'Quantidade inválida.';
    ['valor_oleo', 'valor_filtros', 'valor_mao_obra'].forEach((c, i) => { const v = valores[i]; if (v != null && (Number.isNaN(v) || v < 0)) e[c] = 'Valor inválido.'; });
    if (!ikm && !imes) e.intervalo_km = 'Informe o intervalo em km, em meses ou os dois.';
    if (ikm != null && (ikm < 100 || ikm > 200000)) e.intervalo_km = 'Intervalo entre 100 e 200.000 km.';
    if (imes != null && (imes < 1 || imes > 36)) e.intervalo_meses = 'Intervalo entre 1 e 36 meses.';
    if (atual && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da correção (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    if (veiculo && km < veiculo.km_atual && !atual
      && !window.confirm(`A quilometragem é menor que a atual do veículo (${formatarKm(veiculo.km_atual)}). Salvar mesmo assim? A leitura vai aparecer como inconsistente.`)) return;
    setSalvando(true);
    const r = await gravarRegistro('trocas_oleo', atual, {
      veiculo_id: f.veiculo_id, data: f.data, km, tipo_oleo: f.tipo_oleo.trim() || null, quantidade_l: qtd,
      filtro_oleo: f.filtro_oleo, filtro_combustivel: f.filtro_combustivel, filtro_ar: f.filtro_ar,
      outros_filtros: f.outros_filtros.trim() || null, fornecedor: f.fornecedor.trim() || null,
      valor_oleo: numeroOuZero(valores[0]), valor_filtros: numeroOuZero(valores[1]), valor_mao_obra: numeroOuZero(valores[2]),
      intervalo_km: ikm, intervalo_meses: imes, manutencao_id: f.manutencao_id || null, observacoes: f.observacoes.trim() || null,
    }, atual ? f.motivo : undefined);
    setSalvando(false);
    if (r.erro) { notificar('erro', r.erro); return; }
    notificar('sucesso', atual ? 'Troca de óleo corrigida.' : 'Troca de óleo registrada.');
    aoSalvar();
  }

  const proxKm = Number(f.km) && Number(f.intervalo_km) ? Number(f.km) + Number(f.intervalo_km) : null;
  return (
    <Modal titulo={atual ? 'Corrigir troca de óleo' : 'Registrar troca de óleo'} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><SelecaoVeiculo veiculos={veiculos} valor={f.veiculo_id} aoMudar={escolherVeiculo} obrigatorio />
          {erros.veiculo_id && <p className="mt-1 text-xs text-red-600" role="alert">{erros.veiculo_id}</p>}</div>
        <Campo rotulo="Data da troca" obrigatorio erro={erros.data}>
          <input type="date" className="campo" max={hojeBrasilia()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Quilometragem" obrigatorio erro={erros.km} ajuda={veiculo ? `Atual do veículo: ${formatarKm(veiculo.km_atual)}` : undefined}>
          <input className="campo" inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        <Campo rotulo="Tipo de óleo"><input className="campo" maxLength={80} value={f.tipo_oleo} onChange={(e) => setF({ ...f, tipo_oleo: e.target.value })} placeholder="Ex.: 15W40" /></Campo>
        <Campo rotulo="Quantidade (litros)" erro={erros.quantidade_l}><input className="campo" inputMode="decimal" value={f.quantidade_l} onChange={(e) => setF({ ...f, quantidade_l: e.target.value })} /></Campo>
        <Campo rotulo="Fornecedor / oficina"><input className="campo" maxLength={120} value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></Campo>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-sm font-medium text-slate-700">Filtros trocados</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {([['filtro_oleo', 'Filtro de óleo'], ['filtro_combustivel', 'Filtro de combustível'], ['filtro_ar', 'Filtro de ar']] as const).map(([c, n]) => (
              <label key={c} className="flex items-center gap-2"><input type="checkbox" checked={f[c]} onChange={(e) => setF({ ...f, [c]: e.target.checked })} />{n}</label>
            ))}
          </div>
          <input className="campo mt-2" maxLength={200} value={f.outros_filtros} onChange={(e) => setF({ ...f, outros_filtros: e.target.value })} placeholder="Outros filtros (opcional)" aria-label="Outros filtros" />
        </fieldset>
        <Campo rotulo="Valor do óleo (R$)" erro={erros.valor_oleo}><input className="campo" inputMode="decimal" value={f.valor_oleo} onChange={(e) => setF({ ...f, valor_oleo: e.target.value })} /></Campo>
        <Campo rotulo="Valor dos filtros (R$)" erro={erros.valor_filtros}><input className="campo" inputMode="decimal" value={f.valor_filtros} onChange={(e) => setF({ ...f, valor_filtros: e.target.value })} /></Campo>
        <Campo rotulo="Mão de obra (R$)" erro={erros.valor_mao_obra}><input className="campo" inputMode="decimal" value={f.valor_mao_obra} onChange={(e) => setF({ ...f, valor_mao_obra: e.target.value })} /></Campo>
        <div className="flex items-end pb-2 text-sm">Valor total: <b className="ml-1">{formatarMoeda(total)}</b></div>
        <Campo rotulo="Próxima troca a cada (km)" erro={erros.intervalo_km} ajuda={proxKm ? `Próxima troca em ${formatarKm(proxKm)}` : 'Padrão vem do cadastro do veículo.'}>
          <input className="campo" inputMode="numeric" value={f.intervalo_km} onChange={(e) => setF({ ...f, intervalo_km: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        <Campo rotulo="ou a cada (meses)" erro={erros.intervalo_meses} ajuda="Vale o que chegar primeiro.">
          <input className="campo" inputMode="numeric" value={f.intervalo_meses} onChange={(e) => setF({ ...f, intervalo_meses: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        {f.veiculo_id && <SelecaoManutencao veiculoId={f.veiculo_id} valor={f.manutencao_id} aoMudar={(v) => setF({ ...f, manutencao_id: v })} />}
        <Campo rotulo="Observações" className="sm:col-span-2">
          <textarea className="campo" rows={2} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </Campo>
        {atual && <div className="sm:col-span-2"><CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar correção' : 'Salvar troca'}</Botao>
      </div>
    </Modal>
  );
}

