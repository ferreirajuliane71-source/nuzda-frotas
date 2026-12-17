// Comprovante (foto do cupom ou PDF) guardado no armazenamento privado: aberto por link temporário.
import { useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { linkComprovante } from '../lib/fotos';
import { Aviso, Carregando, Modal } from './ui';

export function BotaoComprovante({ caminho }: { caminho: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="rounded p-1.5 text-nuzda-700 hover:bg-nuzda-50" title="Ver comprovante" aria-label="Ver comprovante" onClick={() => setAberto(true)}>
        <Receipt className="h-4 w-4" />
      </button>
      {aberto && <VerComprovante caminho={caminho} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function VerComprovante({ caminho, aoFechar }: { caminho: string; aoFechar: () => void }) {
  const [url, setUrl] = useState('');
  const [erro, setErro] = useState('');
  useEffect(() => { linkComprovante(caminho).then(setUrl, (e: Error) => setErro(e.message)); }, [caminho]);
  const pdf = caminho.endsWith('.pdf');
  return (
    <Modal titulo="Comprovante" aberto aoFechar={aoFechar} largura="max-w-2xl">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!url && !erro && <Carregando />}
      {url && (pdf
        ? <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-nuzda-700 underline">Abrir o PDF do comprovante</a>
        : <img src={url} alt="Foto do comprovante" className="mx-auto max-h-[70vh] rounded-lg border border-slate-200 object-contain" />)}
      {url && <p className="mt-3 text-xs text-slate-500">Link temporário (válido por 1 hora). <a href={url} target="_blank" rel="noreferrer" className="underline">Abrir em nova aba</a></p>}
    </Modal>
  );
}
