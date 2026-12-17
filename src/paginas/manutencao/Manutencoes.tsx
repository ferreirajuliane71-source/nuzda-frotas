import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Paperclip, Pencil, Plus, Wrench } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { decimalParaCampo, formatarData, formatarKm, formatarMoeda, hojeBrasilia, lerDecimal } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { gravarRegistro } from '../../lib/gravar';
import { useMotoristasOpcoes, useVeiculosOpcoes, type OpcaoVeiculo } from '../../lib/opcoes';
import { CATEGORIAS_MANUTENCAO, ORIGENS_MANUTENCAO, PRIORIDADES, STATUS_MANUTENCAO } from '../../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao, Selo } from '../../componentes/ui';
import { CampoMotivo, Exportar, FiltroPeriodo, Indicador, SelecaoMotorista, SelecaoVeiculo, SemRegistros } from '../../componentes/lancamentos';
import { HistoricoAlteracoes } from '../../componentes/HistoricoAlteracoes';
import { useNotificar } from '../../componentes/notificacoes';
import { AnexosManutencao } from '../../componentes/AnexosManutencao';

export interface Manutencao {
  id: string; numero: number; veiculo_id: string; motorista_id: string | null; data_identificacao: string; km: number | null;
  tipo: 'preventiva' | 'corretiva'; categoria: string; descricao_problema: string; servico_necessario: string | null;
  fornecedor: string | null; valor_orcado: number | null; valor_pecas: number | null; valor_mao_obra: number | null;
  valor_total_realizado: number | null; data_prevista: string | null; km_previsto: number | null; data_realizacao: string | null;
  km_realizacao: number | null; servicos_realizados: string | null; responsavel: string | null; observacoes: string | null;
  origem: string; prioridade: string; status: string; versao: number; veiculos?: { placa: string; km_atual: number };
}

const ABERTAS = ['pendente', 'em_analise', 'programada', 'em_manutencao'];
const COR_STATUS: Record<string, 'cinza' | 'amarelo' | 'azul' | 'laranja' | 'verde' | 'vermelho'> = {
  pendente: 'vermelho', em_analise: 'amarelo', programada: 'azul', em_manutencao: 'laranja', concluida: 'verde', cancelada: 'cinza',
};
const COR_PRIORIDADE: Record<string, 'cinza' | 'amarelo' | 'laranja' | 'vermelho'> = { baixa: 'cinza', media: 'amarelo', alta: 'laranja', critica: 'vermelho' };
const POR_PAGINA = 50;

export function Manutencoes() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ de: '', ate: '', veiculo: '', status: 'abertas', tipo: '', categoria: '', prioridade: '' });
  const [lista, setLista] = useState<Manutencao[] | null>(null);
  const [alertas, setAlertas] = useState<Record<string, 'proxima' | 'vencida'>>({});
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<{ m: Manutencao | null; concluir?: boolean } | null>(null);
  const [cancelando, setCancelando] = useState<Manutencao | null>(null);
  const [anexos, setAnexos] = useState<Manutencao | null>(null);

  const carregar = useCallback(async () => {
    let q = supabase.from('manutencoes').select('*, veiculos(placa, km_atual)').order('numero', { ascending: false });
    if (filtro.status === 'abertas') q = q.in('status', ABERTAS); else if (filtro.status) q = q.eq('status', filtro.status);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo);
    if (filtro.categoria) q = q.eq('categoria', filtro.categoria);
    if (filtro.prioridade) q = q.eq('prioridade', filtro.prioridade);
    if (filtro.de) q = q.gte('data_identificacao', filtro.de);
    if (filtro.ate) q = q.lte('data_identificacao', filtro.ate);
    const { data, error } = await q.range(0, 4999);
    if (error) { setErro(mensagemErro(error)); return; }
    setErro(''); setLista(data as Manutencao[]);
    const a = await supabase.from('vw_manutencoes_alertas').select('id, situacao');
    setAlertas(Object.fromEntries((a.data ?? []).map((x: { id: string; situacao: 'proxima' | 'vencida' }) => [x.id, x.situacao])));
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  const todas = lista ?? [];
  const conta = (s: string) => todas.filter((m) => m.status === s).length;
  const realizado = todas.filter((m) => m.status === 'concluida').reduce((t, m) => t + Number(m.valor_total_realizado ?? 0), 0);
  const sel = (campo: 'status' | 'tipo' | 'categoria' | 'prioridade', rotulo: string, opcoes: Record<string, string>, extra?: [string, string][]) => (
    <Campo rotulo={rotulo}>
      <select className="campo" value={filtro[campo]} onChange={(e) => { setPagina(1); setFiltro({ ...filtro, [campo]: e.target.value }); }}>
        {extra?.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        <option value="">Todos</option>
        {Object.entries(opcoes).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </select>
    </Campo>
  );

  return (
    <>
      <CabecalhoPagina titulo="Manutenções" subtitulo="Preventivas e corretivas, do problema identificado até a conclusão"
        icone={<Wrench className="h-5 w-5" />} cor="#DC2626" />
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {sel('status', 'Status', STATUS_MANUTENCAO, [['abertas', 'Em aberto']])}
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        {sel('tipo', 'Tipo', { preventiva: 'Preventiva', corretiva: 'Corretiva' })}
        {sel('categoria', 'Categoria', CATEGORIAS_MANUTENCAO)}
        {sel('prioridade', 'Prioridade', PRIORIDADES)}
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Indicador titulo="Pendentes" valor={conta('pendente')} />
        <Indicador titulo="Programadas" valor={conta('programada')} />
        <Indicador titulo="Em manutenção" valor={conta('em_manutencao')} />
        <Indicador titulo="Vencidas" valor={<span className="text-red-700">{Object.values(alertas).filter((s) => s === 'vencida').length}</span>} dica="Data ou km previstos já passaram" />
        <Indicador titulo="Valor realizado (na lista)" valor={formatarMoeda(realizado)} dica="Soma das concluídas exibidas" />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Botao className="nao-imprimir" icone={<Plus className="h-4 w-4" />} onClick={() => setEditando({ m: null })}>Nova manutenção</Botao>
        <Exportar nome="manutencoes" linhas={todas} colunas={[
          { titulo: 'Nº', valor: (m) => m.numero }, { titulo: 'Identificação', valor: (m) => formatarData(m.data_identificacao) },
          { titulo: 'Placa', valor: (m) => exibirPlaca(m.veiculos?.placa ?? '') }, { titulo: 'Km', valor: (m) => m.km },
          { titulo: 'Tipo', valor: (m) => (m.tipo === 'preventiva' ? 'Preventiva' : 'Corretiva') }, { titulo: 'Categoria', valor: (m) => CATEGORIAS_MANUTENCAO[m.categoria] },
          { titulo: 'Problema', valor: (m) => m.descricao_problema }, { titulo: 'Serviço necessário', valor: (m) => m.servico_necessario },
          { titulo: 'Fornecedor', valor: (m) => m.fornecedor }, { titulo: 'Orçado', valor: (m) => m.valor_orcado },
          { titulo: 'Peças', valor: (m) => m.valor_pecas }, { titulo: 'Mão de obra', valor: (m) => m.valor_mao_obra },
          { titulo: 'Total realizado', valor: (m) => m.valor_total_realizado }, { titulo: 'Previsão', valor: (m) => formatarData(m.data_prevista) },
          { titulo: 'Km previsto', valor: (m) => m.km_previsto }, { titulo: 'Realização', valor: (m) => formatarData(m.data_realizacao) },
          { titulo: 'Serviços realizados', valor: (m) => m.servicos_realizados }, { titulo: 'Responsável', valor: (m) => m.responsavel },
          { titulo: 'Origem', valor: (m) => ORIGENS_MANUTENCAO[m.origem] }, { titulo: 'Prioridade', valor: (m) => PRIORIDADES[m.prioridade] },
          { titulo: 'Status', valor: (m) => STATUS_MANUTENCAO[m.status] },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Data</th><th>Placa</th><th>Categoria / problema</th><th>Prioridade</th><th>Status</th>
              <th>Previsão</th><th className="text-right">Valor</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={9} texto="Nenhuma manutenção com este filtro." />}
              {lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((m) => (
                <tr key={m.id} className={m.status === 'cancelada' ? 'text-slate-400' : ''}>
                  <td className="font-medium">{m.numero}</td>
                  <td>{formatarData(m.data_identificacao)}</td>
                  <td className="font-medium">{exibirPlaca(m.veiculos?.placa ?? '')}</td>
                  <td><div className="font-medium">{CATEGORIAS_MANUTENCAO[m.categoria]} · {m.tipo === 'preventiva' ? 'Preventiva' : 'Corretiva'}</div>
                    <div className="max-w-xs truncate text-xs text-slate-500" title={m.descricao_problema}>{m.descricao_problema}</div></td>
                  <td><Selo cor={COR_PRIORIDADE[m.prioridade]}>{PRIORIDADES[m.prioridade]}</Selo></td>
                  <td><Selo cor={COR_STATUS[m.status]}>{STATUS_MANUTENCAO[m.status]}</Selo>
                    {alertas[m.id] && <div className="mt-1"><Selo cor={alertas[m.id] === 'vencida' ? 'vermelho' : 'amarelo'}>{alertas[m.id] === 'vencida' ? 'Vencida' : 'Próxima'}</Selo></div>}</td>
                  <td className="whitespace-nowrap">{m.data_prevista ? formatarData(m.data_prevista) : ''}{m.km_previsto != null && <div className="text-xs text-slate-500">{formatarKm(m.km_previsto)}</div>}{!m.data_prevista && m.km_previsto == null && '—'}</td>
                  <td className="text-right">{m.valor_total_realizado != null ? formatarMoeda(Number(m.valor_total_realizado)) : m.valor_orcado != null ? <span className="text-slate-500">Orç. {formatarMoeda(Number(m.valor_orcado))}</span> : '—'}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Anexos" aria-label="Anexos" onClick={() => setAnexos(m)}><Paperclip className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Abrir / editar" onClick={() => setEditando({ m })}><Pencil className="h-4 w-4" /></button>
                    {ABERTAS.includes(m.status) && <>
                      <button className="rounded p-1.5 text-green-700 hover:bg-green-50" title="Concluir" onClick={() => setEditando({ m, concluir: true })}><CheckCircle2 className="h-4 w-4" /></button>
                      <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar manutenção" onClick={() => setCancelando(m)}><Ban className="h-4 w-4" /></button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}
      {editando && <FormManutencao atual={editando.m} concluir={editando.concluir} veiculos={veiculos}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
      {anexos && <AnexosManutencao manutencao={anexos} aoFechar={() => setAnexos(null)} />}
      {cancelando && <CancelarManutencao m={cancelando} aoFechar={() => setCancelando(null)} aoSalvar={() => { setCancelando(null); carregar(); }} />}
    </>
  );
}

function CancelarManutencao({ m, aoFechar, aoSalvar }: { m: Manutencao; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const r = await gravarRegistro('manutencoes', m, { status: 'cancelada' }, motivo);
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    notificar('sucesso', `Manutenção nº ${m.numero} cancelada. Ela continua no histórico.`);
    aoSalvar();
  }
  return (
    <Modal titulo={`Cancelar manutenção nº ${m.numero}`} aberto aoFechar={aoFechar}>
      <div className="space-y-4">
        <Aviso tipo="alerta">A manutenção não é apagada: fica como cancelada e o histórico é preservado.</Aviso>
        <CampoMotivo rotulo="Motivo do cancelamento" valor={motivo} aoMudar={setMotivo} erro={erro} />
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao variante="perigo" carregando={salvando} onClick={confirmar}>Cancelar manutenção</Botao>
        </div>
      </div>
    </Modal>
  );
}

function FormManutencao({ atual, concluir, veiculos, aoFechar, aoSalvar }:
  { atual: Manutencao | null; concluir?: boolean; veiculos: OpcaoVeiculo[]; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const motoristas = useMotoristasOpcoes();
  const txt = (v: string | null | undefined) => v ?? '';
  const num = (v: number | null | undefined) => (v != null ? String(v) : '');
  const [f, setF] = useState({
    veiculo_id: txt(atual?.veiculo_id), motorista_id: txt(atual?.motorista_id), data_identificacao: atual?.data_identificacao ?? hojeBrasilia(),
    km: num(atual?.km), tipo: atual?.tipo ?? 'corretiva', categoria: txt(atual?.categoria), descricao_problema: txt(atual?.descricao_problema),
    servico_necessario: txt(atual?.servico_necessario), fornecedor: txt(atual?.fornecedor),
    valor_orcado: decimalParaCampo(atual?.valor_orcado), valor_pecas: decimalParaCampo(atual?.valor_pecas),
    valor_mao_obra: decimalParaCampo(atual?.valor_mao_obra), valor_total_realizado: decimalParaCampo(atual?.valor_total_realizado),
    data_prevista: txt(atual?.data_prevista), km_previsto: num(atual?.km_previsto),
    data_realizacao: atual?.data_realizacao ?? (concluir ? hojeBrasilia() : ''), km_realizacao: num(atual?.km_realizacao),
    servicos_realizados: txt(atual?.servicos_realizados), responsavel: txt(atual?.responsavel), observacoes: txt(atual?.observacoes),
    origem: atual?.origem ?? 'gestor', prioridade: atual?.prioridade ?? 'media', status: concluir ? 'concluida' : atual?.status ?? 'pendente', motivo: '',
  });
  const [totalManual, setTotalManual] = useState(!!atual?.valor_total_realizado);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState(false);
  const veiculo = veiculos.find((v) => v.id === f.veiculo_id);
  const encerrada = atual && ['concluida', 'cancelada'].includes(atual.status);
  const precisaMotivo = !!encerrada;
  const pecas = lerDecimal(f.valor_pecas);
  const mao = lerDecimal(f.valor_mao_obra);
  const soma = (pecas ?? 0) + (mao ?? 0);
  useEffect(() => {
    if (!totalManual && (pecas || mao) && !Number.isNaN(soma)) setF((x) => ({ ...x, valor_total_realizado: decimalParaCampo(Math.round(soma * 100) / 100) }));
  }, [soma, pecas, mao, totalManual]);

  async function salvar() {
    const e: Record<string, string> = {};
    const dinheiro: Record<string, number | null> = {};
    for (const c of ['valor_orcado', 'valor_pecas', 'valor_mao_obra', 'valor_total_realizado'] as const) {
      const v = lerDecimal(f[c]);
      if (v != null && (Number.isNaN(v) || v < 0)) e[c] = 'Valor inválido.';
      dinheiro[c] = v;
    }
    const hoje = hojeBrasilia();
    if (!f.veiculo_id) e.veiculo_id = 'Escolha a placa.';
    if (!f.data_identificacao) e.data_identificacao = 'Informe a data.';
    else if (f.data_identificacao > hoje) e.data_identificacao = 'A data não pode ser futura.';
    if (!f.categoria) e.categoria = 'Escolha a categoria.';
    if (f.descricao_problema.trim().length < 3) e.descricao_problema = 'Descreva o problema ou o serviço.';
    if (f.status === 'programada' && !f.data_prevista && !f.km_previsto) e.data_prevista = 'Para programar, informe a data ou o km previsto.';
    if (f.status === 'concluida') {
      if (!f.data_realizacao) e.data_realizacao = 'Informe a data de realização.';
      else if (f.data_realizacao > hoje) e.data_realizacao = 'A data não pode ser futura.';
      if (f.servicos_realizados.trim().length < 3) e.servicos_realizados = 'Descreva os serviços realizados.';
      if (dinheiro.valor_total_realizado == null) e.valor_total_realizado = 'Informe o valor efetivo (pode ser 0).';
    }
    if (precisaMotivo && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) { notificar('erro', 'Confira os campos destacados.'); return; }
    const inteiro = (s: string) => (s ? Number(s) : null);
    setSalvando(true);
    const r = await gravarRegistro('manutencoes', atual, {
      veiculo_id: f.veiculo_id, motorista_id: f.motorista_id || null, data_identificacao: f.data_identificacao, km: inteiro(f.km),
      tipo: f.tipo, categoria: f.categoria, descricao_problema: f.descricao_problema.trim(), servico_necessario: f.servico_necessario.trim() || null,
      fornecedor: f.fornecedor.trim() || null, ...dinheiro, data_prevista: f.data_prevista || null, km_previsto: inteiro(f.km_previsto),
      data_realizacao: f.data_realizacao || null, km_realizacao: inteiro(f.km_realizacao), servicos_realizados: f.servicos_realizados.trim() || null,
      responsavel: f.responsavel.trim() || null, observacoes: f.observacoes.trim() || null, origem: f.origem, prioridade: f.prioridade, status: f.status,
    }, precisaMotivo ? f.motivo : undefined);
    setSalvando(false);
    if (r.erro) { notificar('erro', r.erro); return; }
    notificar('sucesso', f.status === 'concluida' && atual?.status !== 'concluida' ? 'Manutenção concluída.' : atual ? 'Manutenção atualizada.' : 'Manutenção registrada.');
    aoSalvar();
  }

  const campoNum = (c: 'km' | 'km_previsto' | 'km_realizacao', rotulo: string, ajuda?: string) => (
    <Campo rotulo={rotulo} ajuda={ajuda}><input className="campo" inputMode="numeric" value={f[c]} onChange={(e) => setF({ ...f, [c]: e.target.value.replace(/\D/g, '') })} /></Campo>
  );
  const campoValor = (c: 'valor_orcado' | 'valor_pecas' | 'valor_mao_obra', rotulo: string) => (
    <Campo rotulo={rotulo} erro={erros[c]}><input className="campo" inputMode="decimal" value={f[c]} onChange={(e) => setF({ ...f, [c]: e.target.value })} /></Campo>
  );
  const opcoes = (o: Record<string, string>) => Object.entries(o).map(([k, n]) => <option key={k} value={k}>{n}</option>);

  return (
    <Modal titulo={atual ? `Manutenção nº ${atual.numero}` : 'Nova manutenção'} aberto aoFechar={aoFechar} largura="max-w-3xl">
      <div className="space-y-5">
        {encerrada && <Aviso tipo="alerta">Esta manutenção está {STATUS_MANUTENCAO[atual!.status].toLowerCase()}. Qualquer alteração exige motivo e fica no histórico.</Aviso>}
        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="font-semibold text-slate-800 sm:col-span-3">Identificação</h3>
          <div><SelecaoVeiculo veiculos={veiculos} valor={f.veiculo_id} aoMudar={(v) => setF({ ...f, veiculo_id: v })} obrigatorio />
            {erros.veiculo_id && <p className="mt-1 text-xs text-red-600" role="alert">{erros.veiculo_id}</p>}</div>
          <SelecaoMotorista motoristas={motoristas} valor={f.motorista_id} aoMudar={(v) => setF({ ...f, motorista_id: v })} />
          <Campo rotulo="Data de identificação" obrigatorio erro={erros.data_identificacao}>
            <input type="date" className="campo" max={hojeBrasilia()} value={f.data_identificacao} onChange={(e) => setF({ ...f, data_identificacao: e.target.value })} />
          </Campo>
          {campoNum('km', 'Quilometragem', veiculo ? `Atual: ${formatarKm(veiculo.km_atual)}` : undefined)}
          <Campo rotulo="Tipo" obrigatorio><select className="campo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as 'preventiva' })}>
            <option value="corretiva">Corretiva</option><option value="preventiva">Preventiva</option></select></Campo>
          <Campo rotulo="Categoria" obrigatorio erro={erros.categoria}><select className="campo" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            <option value="">Selecione</option>{opcoes(CATEGORIAS_MANUTENCAO)}</select></Campo>
          <Campo rotulo="Origem"><select className="campo" value={f.origem} onChange={(e) => setF({ ...f, origem: e.target.value })}>{opcoes(ORIGENS_MANUTENCAO)}</select></Campo>
          <Campo rotulo="Prioridade"><select className="campo" value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: e.target.value })}>{opcoes(PRIORIDADES)}</select></Campo>
          <Campo rotulo="Status"><select className="campo" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            {Object.entries(STATUS_MANUTENCAO).filter(([k]) => k !== 'cancelada' || atual?.status === 'cancelada').map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
          <Campo rotulo="Descrição do problema" obrigatorio erro={erros.descricao_problema} className="sm:col-span-3">
            <textarea className="campo" rows={2} maxLength={2000} value={f.descricao_problema} onChange={(e) => setF({ ...f, descricao_problema: e.target.value })} />
          </Campo>
          <Campo rotulo="Serviço necessário" className="sm:col-span-3">
            <textarea className="campo" rows={2} maxLength={2000} value={f.servico_necessario} onChange={(e) => setF({ ...f, servico_necessario: e.target.value })} />
          </Campo>
        </section>
        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="font-semibold text-slate-800 sm:col-span-3">Programação e orçamento</h3>
          <Campo rotulo="Data prevista" erro={erros.data_prevista}><input type="date" className="campo" value={f.data_prevista} onChange={(e) => setF({ ...f, data_prevista: e.target.value })} /></Campo>
          {campoNum('km_previsto', 'Km previsto')}
          <Campo rotulo="Fornecedor / oficina"><input className="campo" maxLength={120} value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></Campo>
          {campoValor('valor_orcado', 'Valor orçado (R$)')}
          <Campo rotulo="Responsável"><input className="campo" maxLength={120} value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} /></Campo>
        </section>
        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="font-semibold text-slate-800 sm:col-span-3">Realização {f.status === 'concluida' && <span className="text-sm font-normal text-red-600">(obrigatório para concluir)</span>}</h3>
          <Campo rotulo="Data de realização" erro={erros.data_realizacao}><input type="date" className="campo" max={hojeBrasilia()} value={f.data_realizacao} onChange={(e) => setF({ ...f, data_realizacao: e.target.value })} /></Campo>
          {campoNum('km_realizacao', 'Km na realização')}
          <div />
          {campoValor('valor_pecas', 'Peças (R$)')}
          {campoValor('valor_mao_obra', 'Mão de obra (R$)')}
          <Campo rotulo="Valor total efetivo (R$)" erro={erros.valor_total_realizado} ajuda="Peças + mão de obra; ajuste se a nota for diferente.">
            <input className="campo" inputMode="decimal" value={f.valor_total_realizado} onChange={(e) => { setTotalManual(true); setF({ ...f, valor_total_realizado: e.target.value }); }} />
          </Campo>
          <Campo rotulo="Serviços realizados" erro={erros.servicos_realizados} className="sm:col-span-3">
            <textarea className="campo" rows={2} maxLength={4000} value={f.servicos_realizados} onChange={(e) => setF({ ...f, servicos_realizados: e.target.value })} />
          </Campo>
          <Campo rotulo="Observações" className="sm:col-span-3">
            <textarea className="campo" rows={2} maxLength={2000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
          </Campo>
        </section>
        {precisaMotivo && <CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} />}
        {atual && <div>
          <button className="text-sm font-medium text-nuzda-700 hover:underline" onClick={() => setHistorico(!historico)}>{historico ? 'Ocultar' : 'Ver'} histórico de alterações</button>
          {historico && <div className="mt-2"><HistoricoAlteracoes tabela="manutencoes" registroId={atual.id} /></div>}
        </div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{f.status === 'concluida' && atual?.status !== 'concluida' ? 'Concluir manutenção' : 'Salvar'}</Botao>
      </div>
    </Modal>
  );
}
