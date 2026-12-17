// Anexos da manutenção (orçamentos, notas fiscais, fotos). Arquivo privado, aberto por link temporário.
// Remover não apaga: inativa com motivo, que fica no histórico.
import { useCallback, useEffect, useState } from 'react';
import { FileText, Paperclip, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { enviarAnexoManutencao, linkArquivo } from '../lib/fotos';
import { Aviso, Botao, Campo, Carregando, Modal, Selo } from './ui';
import { CampoMotivo } from './lancamentos';
import { useNotificar } from './notificacoes';

const TIPOS: Record<string, string> = { orcamento: 'Orçamento', nota_fiscal: 'Nota fiscal', foto: 'Foto', outro: 'Outro' };
interface Anexo { id: string; tipo: string; descricao: string | null; caminho: string; nome_original: string | null; criado_em: string; versao: number }

export function AnexosManutencao({ manutencao, aoFechar }: { manutencao: { id: string; numero: number }; aoFechar: () => void }) {
  const notificar = useNotificar();
  const [lista, setLista] = useState<Anexo[] | null>(null);
  const [erro, setErro] = useState('');
  const [f, setF] = useState({ tipo: 'orcamento', descricao: '' });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [chaveArquivo, setChaveArquivo] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [removendo, setRemovendo] = useState<Anexo | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('manutencao_anexos').select('id, tipo, descricao, caminho, nome_original, criado_em, versao')
      .eq('manutencao_id', manutencao.id).eq('cancelado', false).order('criado_em');
    if (error) { setErro(mensagemErro(error)); return; }
    setLista(data as Anexo[]);
    // links temporários (1 hora) já prontos, para abrir com um toque
    const pares = await Promise.all((data as Anexo[]).map(async (a) => [a.id, await linkArquivo('manutencoes', a.caminho).catch(() => '')] as const));
    setUrls(Object.fromEntries(pares));
  }, [manutencao.id]);
  useEffect(() => { carregar(); }, [carregar]);

  async function anexar() {
    if (!arquivo) { notificar('erro', 'Escolha o arquivo.'); return; }
    setEnviando(true);
    try {
      const caminho = await enviarAnexoManutencao(arquivo);
      const { error } = await supabase.from('manutencao_anexos').insert({
        manutencao_id: manutencao.id, tipo: f.tipo, descricao: f.descricao.trim() || null, caminho,
        nome_original: arquivo.name.slice(0, 200), tamanho_bytes: arquivo.size > 5242880 ? null : arquivo.size,
      });
      if (error) throw new Error(mensagemErro(error));
      notificar('sucesso', 'Anexo incluído.');
      setArquivo(null); setChaveArquivo((k) => k + 1); setF({ ...f, descricao: '' });
      await carregar();
    } catch (e) {
      notificar('erro', (e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={`Anexos da manutenção nº ${manutencao.numero}`} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="space-y-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!lista && !erro && <Carregando />}
        {lista && lista.length === 0 && <p className="text-sm text-slate-500">Nenhum anexo.</p>}
        {lista && lista.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {lista.map((a) => (
              <li key={a.id} className="flex items-center gap-3 p-3">
                <FileText className="h-5 w-5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Selo cor="azul">{TIPOS[a.tipo]}</Selo>
                    <span className="truncate text-sm font-medium">{a.descricao ?? a.nome_original ?? 'Arquivo'}</span></div>
                  <div className="text-xs text-slate-500">{new Date(a.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
                </div>
                {urls[a.id]
                  ? <a href={urls[a.id]} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-nuzda-700 hover:bg-nuzda-50">Abrir</a>
                  : <span className="text-xs text-slate-400">…</span>}
                <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Remover anexo" aria-label="Remover anexo" onClick={() => setRemovendo(a)}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <Campo rotulo="Tipo">
            <select className="campo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
              {Object.entries(TIPOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Descrição"><input className="campo" maxLength={200} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: NF 1234 da oficina" /></Campo>
          <Campo rotulo="Arquivo (foto ou PDF, até 5 MB)" className="sm:col-span-2">
            <input key={chaveArquivo} type="file" className="campo" accept="image/*,application/pdf" aria-label="Arquivo do anexo"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </Campo>
          <div className="flex justify-end sm:col-span-2">
            <Botao icone={<Paperclip className="h-4 w-4" />} carregando={enviando} onClick={anexar}>Anexar</Botao>
          </div>
        </div>
      </div>
      {removendo && <RemoverAnexo anexo={removendo} aoFechar={() => setRemovendo(null)} aoSalvar={() => { setRemovendo(null); carregar(); }} />}
    </Modal>
  );
}

function RemoverAnexo({ anexo, aoFechar, aoSalvar }: { anexo: Anexo; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const { data, error } = await supabase.from('manutencao_anexos').update({ cancelado: true, motivo_alteracao: motivo.trim() })
      .eq('id', anexo.id).eq('versao', anexo.versao).select('id');
    setSalvando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    if (!data?.length) { setErro('Este anexo foi alterado por outra pessoa. Recarregue e tente de novo.'); return; }
    notificar('sucesso', 'Anexo removido. Ele continua no histórico.');
    aoSalvar();
  }
  return (
    <Modal titulo="Remover anexo" aberto aoFechar={aoFechar}>
      <div className="space-y-4">
        <Aviso tipo="alerta">O arquivo não é apagado: sai da lista e a remoção fica registrada no histórico.</Aviso>
        <CampoMotivo rotulo="Motivo da remoção" valor={motivo} aoMudar={setMotivo} erro={erro} />
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao variante="perigo" carregando={salvando} onClick={confirmar}>Remover anexo</Botao>
        </div>
      </div>
    </Modal>
  );
}
