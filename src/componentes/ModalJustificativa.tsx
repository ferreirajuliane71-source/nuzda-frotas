import { useState, type ReactNode } from 'react';
import { Aviso, Botao, Campo, Modal } from './ui';

/** Modal genérico para ações que exigem justificativa (inativar, ajustar km, corrigir placa) */
export function ModalJustificativa({ titulo, aberto, aoFechar, aoConfirmar, textoBotao, perigo, children }: {
  titulo: string; aberto: boolean; aoFechar: () => void; textoBotao: string; perigo?: boolean; children?: ReactNode;
  aoConfirmar: (justificativa: string) => Promise<string | null>; // retorna mensagem de erro ou null
}) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function confirmar() {
    if (texto.trim().length < 5) { setErro('Escreva a justificativa (mínimo 5 caracteres).'); return; }
    setEnviando(true);
    const r = await aoConfirmar(texto.trim());
    setEnviando(false);
    if (r) setErro(r);
    else { setTexto(''); setErro(''); aoFechar(); }
  }

  return (
    <Modal titulo={titulo} aberto={aberto} aoFechar={() => { if (!enviando) { setErro(''); aoFechar(); } }}>
      <div className="space-y-4">
        {children}
        <Campo rotulo="Justificativa" obrigatorio>
          <textarea className="campo" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} autoFocus />
        </Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>Cancelar</Botao>
          <Botao variante={perigo ? 'perigo' : 'primario'} carregando={enviando} onClick={confirmar}>{textoBotao}</Botao>
        </div>
      </div>
    </Modal>
  );
}
