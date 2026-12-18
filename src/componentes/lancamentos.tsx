// Peças comuns aos módulos de lançamentos (abastecimentos, óleo, pneus, manutenções, outras despesas).
import { useState, type ReactNode } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import type { Coluna } from '../lib/exportar';
import { baixarPdf, baixarXlsx, type Relatorio } from '../lib/relatorio';
import { exibirPlaca } from '../lib/validacoes';
import type { OpcaoMotorista, OpcaoVeiculo } from '../lib/opcoes';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { Aviso, Botao, Campo, Modal } from './ui';
import { useNotificar } from './notificacoes';

export function Abas<T extends string>({ abas, atual, aoMudar }: { abas: [T, string][]; atual: T; aoMudar: (a: T) => void }) {
  return (
    <div className="nao-imprimir mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      {abas.map(([k, n]) => (
        <button key={k} role="tab" aria-selected={atual === k} onClick={() => aoMudar(k)}
          className={`border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap ${atual === k ? 'border-nuzda-600 text-nuzda-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{n}</button>
      ))}
    </div>
  );
}

/** Exporta a lista que está na tela: Excel (.xlsx), PDF com a identidade Nuzda e impressão. */
export function Exportar<T>({ nome, colunas, linhas, titulo, periodo }:
  { nome: string; colunas: Coluna<T>[]; linhas: T[]; titulo?: string; periodo?: string }) {
  const notificar = useNotificar();
  const [gerando, setGerando] = useState('');
  const relatorio = (): Relatorio => ({
    titulo: titulo ?? nome.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), nomeArquivo: nome, periodo,
    secoes: [{ colunas: colunas.map((c) => ({ titulo: c.titulo, valor: c.valor })), linhas }],
  });
  async function gerar(tipo: 'xlsx' | 'pdf') {
    setGerando(tipo);
    try { await (tipo === 'xlsx' ? baixarXlsx(relatorio()) : baixarPdf(relatorio())); }
    catch (e) { notificar('erro', `Não foi possível gerar o arquivo: ${(e as Error).message}`); }
    finally { setGerando(''); }
  }
  return (
    <div className="nao-imprimir flex flex-wrap gap-2">
      <Botao variante="secundario" icone={<FileSpreadsheet className="h-4 w-4" />} disabled={!linhas.length || !!gerando}
        onClick={() => gerar('xlsx')}>{gerando === 'xlsx' ? 'Gerando…' : 'Excel'}</Botao>
      <Botao variante="secundario" icone={<FileDown className="h-4 w-4" />} disabled={!linhas.length || !!gerando}
        onClick={() => gerar('pdf')}>{gerando === 'pdf' ? 'Gerando…' : 'PDF'}</Botao>
      <Botao variante="secundario" icone={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Imprimir</Botao>
    </div>
  );
}

export function SelecaoVeiculo({ veiculos, valor, aoMudar, todos, rotulo = 'Placa', obrigatorio, incluirInativos }:
  { veiculos: OpcaoVeiculo[]; valor: string; aoMudar: (id: string) => void; todos?: boolean; rotulo?: string; obrigatorio?: boolean; incluirInativos?: boolean }) {
  const lista = veiculos.filter((v) => incluirInativos || v.status !== 'inativo' || v.id === valor);
  return (
    <Campo rotulo={rotulo} obrigatorio={obrigatorio}>
      <select className="campo" value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{todos ? 'Todas' : 'Selecione'}</option>
        {lista.map((v) => <option key={v.id} value={v.id}>{exibirPlaca(v.placa)} — {v.marca} {v.modelo}</option>)}
      </select>
    </Campo>
  );
}

export function SelecaoMotorista({ motoristas, valor, aoMudar, todos, rotulo = 'Motorista' }:
  { motoristas: OpcaoMotorista[]; valor: string; aoMudar: (id: string) => void; todos?: boolean; rotulo?: string }) {
  const lista = motoristas.filter((m) => m.ativo || m.id === valor || todos);
  return (
    <Campo rotulo={rotulo}>
      <select className="campo" value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{todos ? 'Todos' : 'Não informado'}</option>
        {lista.map((m) => <option key={m.id} value={m.id}>{m.nome_completo}</option>)}
      </select>
    </Campo>
  );
}

export function FiltroPeriodo({ de, ate, aoMudar }: { de: string; ate: string; aoMudar: (de: string, ate: string) => void }) {
  return (
    <>
      <Campo rotulo="De"><input type="date" className="campo" value={de} onChange={(e) => aoMudar(e.target.value, ate)} /></Campo>
      <Campo rotulo="Até"><input type="date" className="campo" value={ate} onChange={(e) => aoMudar(de, e.target.value)} /></Campo>
    </>
  );
}

/** Campo obrigatório para correções e cancelamentos (vai para o histórico) */
export function CampoMotivo({ valor, aoMudar, erro, rotulo = 'Motivo da correção' }:
  { valor: string; aoMudar: (v: string) => void; erro?: string; rotulo?: string }) {
  return (
    <Campo rotulo={rotulo} obrigatorio erro={erro} ajuda="Fica registrado no histórico de alterações.">
      <textarea className="campo" rows={2} maxLength={500} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </Campo>
  );
}

export function Indicador({ titulo, valor, dica }: { titulo: string; valor: ReactNode; dica?: string }) {
  return (
    <div className="cartao p-4">
      <div className="text-sm text-slate-600">{titulo}</div>
      <div className="mt-1 text-xl font-bold text-slate-900">{valor}</div>
      {dica && <div className="mt-1 text-xs text-slate-500">{dica}</div>}
    </div>
  );
}

export function SemRegistros({ colunas, texto = 'Nenhum registro encontrado.' }: { colunas: number; texto?: string }) {
  return <tr><td colSpan={colunas} className="py-6 text-center text-slate-500">{texto}</td></tr>;
}

/** Cancela um lançamento (não apaga): exige motivo, que vai para o histórico. */
export function ModalCancelar({ tabela, registro, titulo, aoFechar, aoSalvar }:
  { tabela: string; registro: { id: string; versao: number }; titulo: string; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const { data, error } = await supabase.from(tabela).update({ cancelado: true, motivo_alteracao: motivo.trim() })
      .eq('id', registro.id).eq('versao', registro.versao).select('id');
    setSalvando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    if (!data?.length) { setErro('Este lançamento foi alterado por outra pessoa. Recarregue a página e tente de novo.'); return; }
    notificar('sucesso', 'Lançamento cancelado. Ele continua no histórico.');
    aoSalvar();
  }
  return (
    <Modal titulo={titulo} aberto aoFechar={aoFechar}>
      <div className="space-y-4">
        <Aviso tipo="alerta">O lançamento não é apagado: fica marcado como cancelado, sai dos totais e o histórico é preservado.</Aviso>
        <CampoMotivo rotulo="Motivo do cancelamento" valor={motivo} aoMudar={setMotivo} erro={erro} />
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao variante="perigo" carregando={salvando} onClick={confirmar}>Cancelar lançamento</Botao>
        </div>
      </div>
    </Modal>
  );
}

