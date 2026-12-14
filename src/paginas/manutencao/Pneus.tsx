import { useCallback, useEffect, useState } from 'react';
import { Ban, CircleDot, Pencil, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { decimalParaCampo, formatarData, formatarKm, formatarMoeda, hojeBrasilia, lerDecimal } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { gravarRegistro, numeroOuZero } from '../../lib/gravar';
import { useVeiculosOpcoes, type OpcaoVeiculo } from '../../lib/opcoes';
import { SERVICOS_PNEU } from '../../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao } from '../../componentes/ui';
import { CampoMotivo, Exportar, FiltroPeriodo, Indicador, ModalCancelar, SelecaoVeiculo, SemRegistros } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';
import { SelecaoManutencao } from './SelecaoManutencao';

interface Servico {
  id: string; veiculo_id: string; data: string; km: number | null; tipo_servico: string; marca: string | null; modelo: string | null;
  medida: string | null; numero_fogo: string | null; quantidade: number; posicao: string | null; fornecedor: string | null;
  valor_unitario: number; valor_total: number; manutencao_id: string | null; observacoes: string | null; cancelado: boolean;
  versao: number; veiculos?: { placa: string };
}

const POR_PAGINA = 50;

export function Pneus() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ de: `${hojeBrasilia().slice(0, 4)}-01-01`, ate: hojeBrasilia(), veiculo: '', tipo: '', cancelados: false });
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<Servico | 'novo' | null>(null);
  const [cancelando, setCancelando] = useState<Servico | null>(null);
  const carregar = useCallback(async () => {
    let q = supabase.from('servicos_pneus').select('*, veiculos(placa)').gte('data', filtro.de).lte('data', filtro.ate)
      .order('data', { ascending: false });
    if (!filtro.cancelados) q = q.eq('cancelado', false);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.tipo) q = q.eq('tipo_servico', filtro.tipo);
    const { data, error } = await q.range(0, 4999);
    if (error) setErro(mensagemErro(error)); else { setErro(''); setLista(data as Servico[]); }
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);
  const validos = (lista ?? []).filter((s) => !s.cancelado);
  const soma = (tipos: string[]) => validos.filter((s) => tipos.includes(s.tipo_servico)).reduce((t, s) => t + s.quantidade, 0);

  return (
    <>
      <CabecalhoPagina titulo="Pneus" subtitulo="Compras, recapagens, rodízios, consertos e demais serviços"
        icone={<CircleDot className="h-5 w-5" />} cor="#475569" />
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        <Campo rotulo="Serviço">
          <select className="campo" value={filtro.tipo} onChange={(e) => { setPagina(1); setFiltro({ ...filtro, tipo: e.target.value }); }}>
            <option value="">Todos</option>
            {Object.entries(SERVICOS_PNEU).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={filtro.cancelados} onChange={(e) => setFiltro({ ...filtro, cancelados: e.target.checked })} />Mostrar cancelados
        </label>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Indicador titulo="Total gasto com pneus" valor={formatarMoeda(validos.reduce((t, s) => t + Number(s.valor_total), 0))} />
        <Indicador titulo="Pneus adquiridos" valor={soma(['compra', 'substituicao'])} dica="Compras e substituições" />
        <Indicador titulo="Recapagens" valor={soma(['recapagem'])} />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Botao className="nao-imprimir" icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')}>Registrar serviço de pneu</Botao>
        <Exportar nome={`pneus-${filtro.de}-a-${filtro.ate}`} linhas={validos} colunas={[
          { titulo: 'Data', valor: (s) => formatarData(s.data) }, { titulo: 'Placa', valor: (s) => exibirPlaca(s.veiculos?.placa ?? '') },
          { titulo: 'Km', valor: (s) => s.km }, { titulo: 'Serviço', valor: (s) => SERVICOS_PNEU[s.tipo_servico] },
          { titulo: 'Marca', valor: (s) => s.marca }, { titulo: 'Modelo', valor: (s) => s.modelo }, { titulo: 'Medida', valor: (s) => s.medida },
          { titulo: 'Nº de fogo / série', valor: (s) => s.numero_fogo }, { titulo: 'Quantidade', valor: (s) => s.quantidade },
          { titulo: 'Posição', valor: (s) => s.posicao }, { titulo: 'Fornecedor', valor: (s) => s.fornecedor },
          { titulo: 'Valor unitário', valor: (s) => Number(s.valor_unitario) }, { titulo: 'Valor total', valor: (s) => Number(s.valor_total) },
          { titulo: 'Observações', valor: (s) => s.observacoes },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Placa</th><th>Serviço</th><th>Pneu</th><th className="text-right">Qtd.</th><th>Posição</th>
              <th>Fornecedor</th><th className="text-right">Total</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={9} />}
              {lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((s) => (
                <tr key={s.id} className={s.cancelado ? 'text-slate-400 line-through' : ''}>
                  <td>{formatarData(s.data)}{s.km != null && <div className="text-xs text-slate-500">{formatarKm(s.km)}</div>}</td>
                  <td className="font-medium">{exibirPlaca(s.veiculos?.placa ?? '')}</td>
                  <td>{SERVICOS_PNEU[s.tipo_servico]}</td>
                  <td>{[s.marca, s.modelo, s.medida].filter(Boolean).join(' ') || '—'}{s.numero_fogo && <div className="text-xs text-slate-500">Nº {s.numero_fogo}</div>}</td>
                  <td className="text-right">{s.quantidade}</td>
                  <td>{s.posicao ?? '—'}</td>
                  <td>{s.fornecedor ?? '—'}</td>
                  <td className="text-right">{formatarMoeda(Number(s.valor_total))}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">{!s.cancelado && <>
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Corrigir" onClick={() => setEditando(s)}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar lançamento" onClick={() => setCancelando(s)}><Ban className="h-4 w-4" /></button>
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}
      {editando && <FormPneu atual={editando === 'novo' ? null : editando} veiculos={veiculos}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
      {cancelando && <ModalCancelar tabela="servicos_pneus" registro={cancelando} titulo="Cancelar serviço de pneu"
        aoFechar={() => setCancelando(null)} aoSalvar={() => { setCancelando(null); carregar(); }} />}
    </>
  );
}

function FormPneu({ atual, veiculos, aoFechar, aoSalvar }:
  { atual: Servico | null; veiculos: OpcaoVeiculo[]; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [f, setF] = useState({
    veiculo_id: atual?.veiculo_id ?? '', data: atual?.data ?? hojeBrasilia(), km: atual?.km != null ? String(atual.km) : '',
    tipo_servico: atual?.tipo_servico ?? '', marca: atual?.marca ?? '', modelo: atual?.modelo ?? '', medida: atual?.medida ?? '',
    numero_fogo: atual?.numero_fogo ?? '', quantidade: String(atual?.quantidade ?? 1), posicao: atual?.posicao ?? '',
    fornecedor: atual?.fornecedor ?? '', valor_unitario: decimalParaCampo(atual?.valor_unitario),
    valor_total: decimalParaCampo(atual?.valor_total), manutencao_id: atual?.manutencao_id ?? '', observacoes: atual?.observacoes ?? '', motivo: '',
  });
  const [totalManual, setTotalManual] = useState(!!atual);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const veiculo = veiculos.find((v) => v.id === f.veiculo_id);
  const unit = lerDecimal(f.valor_unitario);
  const qtd = Number(f.quantidade);
  const calculado = unit != null && !Number.isNaN(unit) && qtd > 0 ? Math.round(unit * qtd * 100) / 100 : null;
  useEffect(() => {
    if (!totalManual && calculado != null) setF((x) => ({ ...x, valor_total: decimalParaCampo(calculado) }));
  }, [calculado, totalManual]);

  async function salvar() {
    const e: Record<string, string> = {};
    const total = lerDecimal(f.valor_total);
    if (!f.veiculo_id) e.veiculo_id = 'Escolha a placa.';
    if (!f.data) e.data = 'Informe a data.'; else if (f.data > hojeBrasilia()) e.data = 'A data não pode ser futura.';
    if (!f.tipo_servico) e.tipo_servico = 'Escolha o tipo de serviço.';
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 50) e.quantidade = 'Quantidade entre 1 e 50.';
    if (unit != null && (Number.isNaN(unit) || unit < 0)) e.valor_unitario = 'Valor inválido.';
    if (total != null && (Number.isNaN(total) || total < 0)) e.valor_total = 'Valor inválido.';
    if (atual && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da correção (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    const km = f.km ? Number(f.km) : null;
    if (veiculo && km != null && km < veiculo.km_atual && !atual
      && !window.confirm(`A quilometragem é menor que a atual do veículo (${formatarKm(veiculo.km_atual)}). Salvar mesmo assim? A leitura vai aparecer como inconsistente.`)) return;
    setSalvando(true);
    const r = await gravarRegistro('servicos_pneus', atual, {
      veiculo_id: f.veiculo_id, data: f.data, km, tipo_servico: f.tipo_servico, marca: f.marca.trim() || null,
      modelo: f.modelo.trim() || null, medida: f.medida.trim() || null, numero_fogo: f.numero_fogo.trim() || null, quantidade: qtd,
      posicao: f.posicao.trim() || null, fornecedor: f.fornecedor.trim() || null, valor_unitario: numeroOuZero(unit),
      valor_total: numeroOuZero(total), manutencao_id: f.manutencao_id || null, observacoes: f.observacoes.trim() || null,
    }, atual ? f.motivo : undefined);
    setSalvando(false);
    if (r.erro) { notificar('erro', r.erro); return; }
    notificar('sucesso', atual ? 'Serviço de pneu corrigido.' : 'Serviço de pneu registrado.');
    aoSalvar();
  }

  const texto = (c: 'marca' | 'modelo' | 'medida' | 'numero_fogo' | 'posicao' | 'fornecedor', rotulo: string, max: number, dica?: string) => (
    <Campo rotulo={rotulo}><input className="campo" maxLength={max} value={f[c]} placeholder={dica} onChange={(e) => setF({ ...f, [c]: e.target.value })} /></Campo>
  );
  return (
    <Modal titulo={atual ? 'Corrigir serviço de pneu' : 'Registrar serviço de pneu'} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><SelecaoVeiculo veiculos={veiculos} valor={f.veiculo_id} aoMudar={(v) => setF({ ...f, veiculo_id: v, manutencao_id: '' })} obrigatorio />
          {erros.veiculo_id && <p className="mt-1 text-xs text-red-600" role="alert">{erros.veiculo_id}</p>}</div>
        <Campo rotulo="Tipo de serviço" obrigatorio erro={erros.tipo_servico}>
          <select className="campo" value={f.tipo_servico} onChange={(e) => setF({ ...f, tipo_servico: e.target.value })}>
            <option value="">Selecione</option>
            {Object.entries(SERVICOS_PNEU).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Data" obrigatorio erro={erros.data}>
          <input type="date" className="campo" max={hojeBrasilia()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Quilometragem" ajuda={veiculo ? `Atual do veículo: ${formatarKm(veiculo.km_atual)}` : undefined}>
          <input className="campo" inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        {texto('marca', 'Marca', 60)}
        {texto('modelo', 'Modelo', 60)}
        {texto('medida', 'Medida', 30, 'Ex.: 295/80 R22,5')}
        {texto('numero_fogo', 'Número de fogo ou série', 30)}
        <Campo rotulo="Quantidade" obrigatorio erro={erros.quantidade}>
          <input className="campo" inputMode="numeric" value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        {texto('posicao', 'Posição no veículo', 60, 'Ex.: dianteiro esquerdo')}
        {texto('fornecedor', 'Fornecedor / borracharia', 120)}
        <Campo rotulo="Valor unitário (R$)" erro={erros.valor_unitario}>
          <input className="campo" inputMode="decimal" value={f.valor_unitario} onChange={(e) => setF({ ...f, valor_unitario: e.target.value })} />
        </Campo>
        <Campo rotulo="Valor total (R$)" erro={erros.valor_total} ajuda={calculado != null ? `Quantidade × unitário = ${formatarMoeda(calculado)}` : undefined}>
          <input className="campo" inputMode="decimal" value={f.valor_total} onChange={(e) => { setTotalManual(true); setF({ ...f, valor_total: e.target.value }); }} />
        </Campo>
        {f.veiculo_id && <SelecaoManutencao veiculoId={f.veiculo_id} valor={f.manutencao_id} aoMudar={(v) => setF({ ...f, manutencao_id: v })} />}
        <Campo rotulo="Observações" className="sm:col-span-2">
          <textarea className="campo" rows={2} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </Campo>
        {atual && <div className="sm:col-span-2"><CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar correção' : 'Salvar serviço'}</Botao>
      </div>
    </Modal>
  );
}
