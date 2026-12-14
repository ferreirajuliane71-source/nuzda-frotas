import { useCallback, useEffect, useState } from 'react';
import { Ban, Pencil, Plus, Receipt } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { decimalParaCampo, formatarData, formatarMoeda, hojeBrasilia, lerDecimal } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { gravarRegistro } from '../../lib/gravar';
import { mesAtual, useVeiculosOpcoes, type OpcaoVeiculo } from '../../lib/opcoes';
import { CATEGORIAS_OUTRAS } from '../../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao } from '../../componentes/ui';
import { CampoMotivo, Exportar, FiltroPeriodo, Indicador, ModalCancelar, SelecaoVeiculo, SemRegistros } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';

interface Despesa {
  id: string; veiculo_id: string; data: string; categoria: string; descricao: string; valor: number; observacoes: string | null;
  cancelado: boolean; versao: number; veiculos?: { placa: string };
}
const POR_PAGINA = 50;

export function OutrasDespesas() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ ...mesAtual(), veiculo: '', categoria: '', cancelados: false });
  const [lista, setLista] = useState<Despesa[] | null>(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<Despesa | 'novo' | null>(null);
  const [cancelando, setCancelando] = useState<Despesa | null>(null);
  const carregar = useCallback(async () => {
    let q = supabase.from('outras_despesas').select('*, veiculos(placa)').gte('data', filtro.de).lte('data', filtro.ate).order('data', { ascending: false });
    if (!filtro.cancelados) q = q.eq('cancelado', false);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.categoria) q = q.eq('categoria', filtro.categoria);
    const { data, error } = await q.range(0, 4999);
    if (error) setErro(mensagemErro(error)); else { setErro(''); setLista(data as Despesa[]); }
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);
  const validos = (lista ?? []).filter((d) => !d.cancelado);
  const porCategoria = Object.entries(validos.reduce<Record<string, number>>((t, d) => ({ ...t, [d.categoria]: (t[d.categoria] ?? 0) + Number(d.valor) }), {}))
    .sort((a, b) => b[1] - a[1]);

  return (
    <>
      <CabecalhoPagina titulo="Outras despesas" subtitulo="IPVA, licenciamento, pedágio, multas, estacionamento, lavagem e documentação"
        icone={<Receipt className="h-5 w-5" />} cor="#0F766E" />
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        <Campo rotulo="Categoria">
          <select className="campo" value={filtro.categoria} onChange={(e) => { setPagina(1); setFiltro({ ...filtro, categoria: e.target.value }); }}>
            <option value="">Todas</option>{Object.entries(CATEGORIAS_OUTRAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={filtro.cancelados} onChange={(e) => setFiltro({ ...filtro, cancelados: e.target.checked })} />Mostrar cancelados
        </label>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador titulo="Total no período" valor={formatarMoeda(validos.reduce((t, d) => t + Number(d.valor), 0))} dica={`${validos.length} lançamento(s)`} />
        {porCategoria.slice(0, 3).map(([c, v]) => <Indicador key={c} titulo={CATEGORIAS_OUTRAS[c]} valor={formatarMoeda(v)} />)}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Botao className="nao-imprimir" icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')}>Nova despesa</Botao>
        <Exportar nome={`outras-despesas-${filtro.de}-a-${filtro.ate}`} linhas={validos} colunas={[
          { titulo: 'Data', valor: (d) => formatarData(d.data) }, { titulo: 'Placa', valor: (d) => exibirPlaca(d.veiculos?.placa ?? '') },
          { titulo: 'Categoria', valor: (d) => CATEGORIAS_OUTRAS[d.categoria] }, { titulo: 'Descrição', valor: (d) => d.descricao },
          { titulo: 'Valor', valor: (d) => Number(d.valor) }, { titulo: 'Observações', valor: (d) => d.observacoes },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Placa</th><th>Categoria</th><th>Descrição</th><th className="text-right">Valor</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={6} />}
              {lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((d) => (
                <tr key={d.id} className={d.cancelado ? 'text-slate-400 line-through' : ''}>
                  <td>{formatarData(d.data)}</td>
                  <td className="font-medium">{exibirPlaca(d.veiculos?.placa ?? '')}</td>
                  <td>{CATEGORIAS_OUTRAS[d.categoria]}</td>
                  <td>{d.descricao}{d.observacoes && <div className="text-xs text-slate-500">{d.observacoes}</div>}</td>
                  <td className="text-right">{formatarMoeda(Number(d.valor))}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">{!d.cancelado && <>
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Corrigir" onClick={() => setEditando(d)}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar lançamento" onClick={() => setCancelando(d)}><Ban className="h-4 w-4" /></button>
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}
      {editando && <FormDespesa atual={editando === 'novo' ? null : editando} veiculos={veiculos}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
      {cancelando && <ModalCancelar tabela="outras_despesas" registro={cancelando} titulo="Cancelar despesa"
        aoFechar={() => setCancelando(null)} aoSalvar={() => { setCancelando(null); carregar(); }} />}
    </>
  );
}

function FormDespesa({ atual, veiculos, aoFechar, aoSalvar }:
  { atual: Despesa | null; veiculos: OpcaoVeiculo[]; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [f, setF] = useState({
    veiculo_id: atual?.veiculo_id ?? '', data: atual?.data ?? hojeBrasilia(), categoria: atual?.categoria ?? '',
    descricao: atual?.descricao ?? '', valor: decimalParaCampo(atual?.valor), observacoes: atual?.observacoes ?? '', motivo: '',
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const e: Record<string, string> = {};
    const valor = lerDecimal(f.valor);
    if (!f.veiculo_id) e.veiculo_id = 'Escolha a placa.';
    if (!f.data) e.data = 'Informe a data.';
    if (!f.categoria) e.categoria = 'Escolha a categoria.';
    if (f.descricao.trim().length < 3) e.descricao = 'Descreva a despesa (mínimo 3 caracteres).';
    if (valor == null || Number.isNaN(valor) || valor <= 0) e.valor = 'Informe o valor (maior que zero).';
    if (atual && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da correção (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    const r = await gravarRegistro('outras_despesas', atual, {
      veiculo_id: f.veiculo_id, data: f.data, categoria: f.categoria, descricao: f.descricao.trim(), valor, observacoes: f.observacoes.trim() || null,
    }, atual ? f.motivo : undefined);
    setSalvando(false);
    if (r.erro) { notificar('erro', r.erro); return; }
    notificar('sucesso', atual ? 'Despesa corrigida.' : 'Despesa registrada.');
    aoSalvar();
  }
  return (
    <Modal titulo={atual ? 'Corrigir despesa' : 'Nova despesa'} aberto aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><SelecaoVeiculo veiculos={veiculos} valor={f.veiculo_id} aoMudar={(v) => setF({ ...f, veiculo_id: v })} obrigatorio />
          {erros.veiculo_id && <p className="mt-1 text-xs text-red-600" role="alert">{erros.veiculo_id}</p>}</div>
        <Campo rotulo="Data" obrigatorio erro={erros.data} ajuda="Pode ser futura (ex.: IPVA a vencer).">
          <input type="date" className="campo" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Categoria" obrigatorio erro={erros.categoria}>
          <select className="campo" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            <option value="">Selecione</option>{Object.entries(CATEGORIAS_OUTRAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Valor (R$)" obrigatorio erro={erros.valor}>
          <input className="campo" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
        </Campo>
        <Campo rotulo="Descrição" obrigatorio erro={erros.descricao} className="sm:col-span-2">
          <input className="campo" maxLength={300} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
        </Campo>
        <Campo rotulo="Observações" className="sm:col-span-2">
          <textarea className="campo" rows={2} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </Campo>
        {atual && <div className="sm:col-span-2"><CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar correção' : 'Salvar despesa'}</Botao>
      </div>
    </Modal>
  );
}
