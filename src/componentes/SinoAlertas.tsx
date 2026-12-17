// Sino do topo: abre a lista dos alertas não lidos, com "Marcar como lido" em cada um e "Marcar todos como lidos".
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { marcarAlertas, useAlertas, type Alerta } from '../paginas/Alertas';
import { mensagemErro } from '../lib/erros';
import { useNotificar } from './notificacoes';

export function SinoAlertas() {
  const { naoLidas, lista, recarregar } = useAlertas();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const notificar = useNotificar();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  async function marcar(alertas: Alerta[]) {
    try { await marcarAlertas(alertas, true); } catch (e) { notificar('erro', mensagemErro(e)); }
  }

  const n = naoLidas.length;
  return (
    <div className="relative" ref={caixa}>
      <button onClick={() => { if (!aberto) recarregar(); setAberto(!aberto); }} aria-expanded={aberto} aria-label={lista === null ? 'Notificações: carregando' : `Notificações: ${n} não lida(s)`}
        className="relative rounded-xl border border-slate-200 bg-painel p-2 text-slate-700 hover:border-nuzda-300" title="Notificações">
        <Bell className="h-5 w-5" />
        {n > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{n > 99 ? '99+' : n}</span>
        )}
      </button>
      {aberto && (
        <div role="dialog" aria-label="Notificações"
          className="absolute right-0 z-50 mt-2 w-[min(92vw,400px)] overflow-hidden rounded-2xl border border-slate-200 bg-painel shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <span className="font-bold text-slate-900">Notificações</span>
            <button className="flex items-center gap-1 text-sm font-medium text-nuzda-700 hover:underline disabled:opacity-40 disabled:no-underline"
              disabled={n === 0} onClick={() => marcar(naoLidas)}><CheckCheck className="h-4 w-4" />Marcar todas como lidas</button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {lista === null && <div className="px-4 py-6 text-sm text-slate-500">Carregando…</div>}
            {lista !== null && n === 0 && <div className="px-4 py-6 text-center text-sm text-slate-500">Nenhuma notificação nova.</div>}
            {naoLidas.slice(0, 30).map((a) => (
              <div key={a.chave} className="flex items-start gap-3 border-b border-slate-200/70 px-4 py-3 last:border-0">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${a.gravidade === 'vermelho' ? 'bg-red-600' : 'bg-amber-400'}`} aria-hidden />
                <Link to={a.link} onClick={() => setAberto(false)} className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900">{a.titulo}</div>
                  <div className="text-sm text-nuzda-700">{a.assunto}</div>
                  <div className="truncate text-xs text-slate-500">{a.grupo} · {a.detalhe}</div>
                </Link>
                <button onClick={() => marcar([a])} title="Marcar como lida" aria-label={`Marcar como lida: ${a.titulo} ${a.assunto}`}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-nuzda-300 hover:text-slate-900"><Check className="h-4 w-4" /></button>
              </div>
            ))}
            {n > 30 && <div className="px-4 py-2 text-xs text-slate-500">E mais {n - 30} na central de alertas.</div>}
          </div>
          <Link to="/alertas" onClick={() => setAberto(false)}
            className="block border-t border-slate-200 px-4 py-3 text-center text-sm font-semibold text-nuzda-700 hover:bg-painel-2">Ver todos os alertas</Link>
        </div>
      )}
    </div>
  );
}
