import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

interface Notificacao { id: number; tipo: 'sucesso' | 'erro'; texto: string }
const Ctx = createContext<(tipo: Notificacao['tipo'], texto: string) => void>(() => {});

export function ProvedorNotificacoes({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<Notificacao[]>([]);
  const notificar = useCallback((tipo: Notificacao['tipo'], texto: string) => {
    const id = Date.now() + Math.random();
    setItens((l) => [...l, { id, tipo, texto }]);
    // erros ficam até a pessoa fechar; sucesso some sozinho
    if (tipo === 'sucesso') setTimeout(() => setItens((l) => l.filter((i) => i.id !== id)), 4000);
  }, []);
  return (
    <Ctx.Provider value={notificar}>
      {children}
      <div className="fixed right-4 bottom-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {itens.map((i) => (
          <div key={i.id} className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg ${i.tipo === 'sucesso' ? 'border-green-200 bg-green-50 text-green-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
            {i.tipo === 'sucesso' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="flex-1">{i.texto}</span>
            <button onClick={() => setItens((l) => l.filter((x) => x.id !== i.id))} aria-label="Fechar"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useNotificar() {
  return useContext(Ctx);
}
