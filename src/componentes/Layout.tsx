import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router';
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Menu, X } from 'lucide-react';
import { MODULOS } from '../lib/modulos';
import { useAuth } from '../lib/auth';
import { NOME_PERFIL } from '../lib/tipos';
import { useAlertasCnh } from '../paginas/Alertas';

export function Layout() {
  const { usuario, sair } = useAuth();
  const [recolhido, setRecolhido] = useState(() => window.innerWidth < 1280 && window.innerWidth >= 1024);
  const [aberto, setAberto] = useState(false);
  const alertas = useAlertasCnh();
  const modulos = MODULOS.filter((m) => usuario && m.perfis.includes(usuario.perfil));

  const menu = (compacto: boolean) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
      {modulos.map((m) => (
        <NavLink
          key={m.rota}
          to={m.rota}
          end={m.rota === '/'}
          onClick={() => setAberto(false)}
          title={compacto ? m.nome : undefined}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-nuzda-600 text-white shadow-sm' : 'text-slate-700 hover:bg-nuzda-50'}`}
        >
          {({ isActive }) => (
            <>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ background: isActive ? 'rgba(255,255,255,.18)' : `${m.cor}1a`, color: isActive ? '#fff' : m.cor }}>
                <m.icone className="h-[18px] w-[18px]" />
              </span>
              {!compacto && <span className="truncate">{m.nome}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const marca = (compacto: boolean) => (
    <Link to="/" className="flex items-center gap-2 border-b border-slate-200 px-3 py-3">
      <img src="/mascote-nuzda-128.webp" alt="Mascote Nuzda" className={`${compacto ? 'h-12 w-12' : 'h-16 w-16'} shrink-0 object-contain`} />
      {!compacto && (
        <div className="leading-tight">
          <div className="font-extrabold tracking-tight text-nuzda-700">NUZDA FROTAS</div>
          <div className="text-[11px] text-slate-500">Gestão Inteligente de Frota</div>
        </div>
      )}
    </Link>
  );

  return (
    <div className="flex h-full">
      {/* Menu lateral (computador) */}
      <aside className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all lg:flex ${recolhido ? 'w-[76px]' : 'w-64'}`}>
        {marca(recolhido)}
        {menu(recolhido)}
        <button onClick={() => setRecolhido(!recolhido)}
          className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-xs text-slate-500 hover:bg-slate-50">
          {recolhido ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Recolher menu</>}
        </button>
      </aside>

      {/* Menu em gaveta (celular e tablet) */}
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setAberto(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between pr-2">
              {marca(false)}
              <button onClick={() => setAberto(false)} className="rounded p-2" aria-label="Fechar menu"><X className="h-5 w-5" /></button>
            </div>
            {menu(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setAberto(true)} aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex-1" />
          <Link to="/alertas" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" title="Central de alertas e pendências">
            <Bell className="h-5 w-5" />
            {alertas > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{alertas}</span>
            )}
          </Link>
          <div className="hidden text-right leading-tight sm:block">
            <div className="text-sm font-medium text-slate-800">{usuario?.nome}</div>
            <div className="text-xs text-slate-500">{usuario ? NOME_PERFIL[usuario.perfil] : ''}</div>
          </div>
          <button onClick={sair} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" title="Sair"><LogOut className="h-5 w-5" /></button>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
