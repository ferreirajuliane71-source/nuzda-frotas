import { Construction } from 'lucide-react';
import type { Modulo } from '../lib/modulos';
import { CabecalhoPagina } from '../componentes/ui';

export function EmBreve({ modulo }: { modulo: Modulo }) {
  return (
    <>
      <CabecalhoPagina titulo={modulo.nome} icone={<modulo.icone className="h-5 w-5" />} cor={modulo.cor} />
      <div className="cartao flex flex-col items-center gap-3 p-10 text-center">
        <Construction className="h-10 w-10 text-amber-500" />
        <p className="font-medium text-slate-800">Este módulo será entregue na Fase {modulo.fase} do plano.</p>
        <p className="max-w-md text-sm text-slate-500">Ele ainda não grava informações. Nada é simulado nesta tela.</p>
      </div>
    </>
  );
}
