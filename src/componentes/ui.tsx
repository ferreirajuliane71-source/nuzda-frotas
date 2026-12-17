import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';

type Variante = 'primario' | 'secundario' | 'perigo' | 'fantasma';
const ESTILOS: Record<Variante, string> = {
  primario: 'bg-nuzda-600 text-white hover:bg-[#2d7ee0] shadow-sm',
  secundario: 'bg-painel-2 text-slate-800 border border-slate-200 hover:border-nuzda-500',
  perigo: 'bg-red-600 text-white hover:bg-red-500 shadow-sm',
  fantasma: 'text-slate-600 hover:bg-slate-100',
};

export function Botao({ variante = 'primario', carregando, icone, children, className = '', disabled, ...resto }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; carregando?: boolean; icone?: ReactNode }) {
  return (
    <button
      {...resto}
      disabled={disabled || carregando}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${ESTILOS[variante]} ${className}`}
    >
      {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : icone}
      {children}
    </button>
  );
}

export function Campo({ rotulo, erro, ajuda, obrigatorio, children, className = '' }:
  { rotulo: string; erro?: string; ajuda?: string; obrigatorio?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block">
        <span className="rotulo">{rotulo}{obrigatorio && <span className="text-red-600" aria-hidden="true"> *</span>}</span>
        {children}
      </label>
      {erro ? <span className="mt-1 block text-xs text-red-600" role="alert">{erro}</span>
        : ajuda ? <span className="mt-1 block text-xs text-slate-500">{ajuda}</span> : null}
    </div>
  );
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'sucesso' | 'alerta'; children: ReactNode }) {
  const cores = {
    info: 'border-nuzda-200 bg-nuzda-50 text-nuzda-900',
    erro: 'border-red-200 bg-red-50 text-red-800',
    sucesso: 'border-green-200 bg-green-50 text-green-800',
    alerta: 'border-amber-200 bg-amber-50 text-amber-900',
  }[tipo];
  return <div role={tipo === 'erro' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${cores}`}>{children}</div>;
}

export function Selo({ cor = 'cinza', children }: { cor?: 'verde' | 'amarelo' | 'laranja' | 'vermelho' | 'cinza' | 'azul'; children: ReactNode }) {
  const c = {
    verde: 'bg-green-100 text-green-800', amarelo: 'bg-amber-100 text-amber-800', laranja: 'bg-orange-100 text-orange-800',
    vermelho: 'bg-red-100 text-red-800', cinza: 'bg-slate-200 text-slate-700', azul: 'bg-nuzda-100 text-nuzda-800',
  }[cor];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}

/** Sinaleiro: bolinha colorida com texto */
export function Sinaleiro({ cor, texto }: { cor: 'verde' | 'amarelo' | 'laranja' | 'vermelho' | 'cinza'; texto: string }) {
  const c = { verde: 'bg-green-500', amarelo: 'bg-amber-400', laranja: 'bg-orange-500', vermelho: 'bg-red-600', cinza: 'bg-slate-400' }[cor];
  return <span className="inline-flex items-center gap-2 text-sm"><span className={`h-3 w-3 rounded-full ${c}`} aria-hidden />{texto}</span>;
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{texto}</div>;
}

export function CabecalhoPagina({ titulo, subtitulo, acoes, icone, cor }:
  { titulo: string; subtitulo?: string; acoes?: ReactNode; icone?: ReactNode; cor?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        {icone && <span className="flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-lg ring-1 ring-white/10" style={{ background: cor }}>{icone}</span>}
        <div>
          <h1 className="text-2xl font-extrabold leading-tight text-slate-900">{titulo}</h1>
          {subtitulo && <p className="text-sm text-slate-500">{subtitulo}</p>}
        </div>
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function Modal({ titulo, aberto, aoFechar, children, largura = 'max-w-lg' }:
  { titulo: string; aberto: boolean; aoFechar: () => void; children: ReactNode; largura?: string }) {
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberto, aoFechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-painel shadow-2xl sm:rounded-2xl ${largura}`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="font-semibold text-slate-900">{titulo}</h2>
          <button onClick={aoFechar} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Paginacao({ pagina, total, porPagina, aoMudar }:
  { pagina: number; total: number; porPagina: number; aoMudar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total === 0) return null;
  const inicio = (pagina - 1) * porPagina + 1;
  const fim = Math.min(total, pagina * porPagina);
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-sm text-slate-600">
      <span>{inicio}–{fim} de {total}</span>
      <div className="flex gap-1">
        <Botao variante="secundario" className="px-3 py-1" disabled={pagina <= 1} onClick={() => aoMudar(pagina - 1)}>Anterior</Botao>
        <Botao variante="secundario" className="px-3 py-1" disabled={pagina >= paginas} onClick={() => aoMudar(pagina + 1)}>Próxima</Botao>
      </div>
    </div>
  );
}

export function ItemDado({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{rotulo}</dt>
      <dd className="mt-0.5 text-sm text-slate-800">{valor === null || valor === undefined || valor === '' ? '—' : valor}</dd>
    </div>
  );
}
