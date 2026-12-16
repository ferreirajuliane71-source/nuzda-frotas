import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router';
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Menu, X } from 'lucide-react';
import { MODULOS, type Modulo } from '../lib/modulos';
import { useAuth } from '../lib/auth';
import { NOME_PERFIL } from '../lib/tipos';
import { useTotalAlertas } from '../paginas/Alertas';

/** Nome da página atual para a trilha do topo ("Frigorífico Nuzda / Veículos"). */
function nomePagina(caminho: string): string {
  if (caminho === '/alertas') return 'Alertas';
  const m = MODULOS.filter((x) => x.rota !== '/' && caminho.startsWith(x.rota))[0];
  return m ? m.nome : 'Visão geral';
}

function iniciais(nome?: string) {
  const p = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?';
}

export function Layout() {
  const { usuario, sair } = useAuth();
  const { pathname } = useLocation();
  const [recolhido, setRecolhido] = useState(() => window.innerWidth < 1280 && window.innerWidth >= 1024);
  const [aberto, setAberto] = useState(false);
  const alertas = useTotalAlertas();
  const modulos = MODULOS.filter((m) => usuario && m.perfis.includes(usuario.perfil));

  // agrupa mantendo a ordem do menu
  const grupos: { titulo: string; itens: Modulo[] }[] = [];
  for (const m of modulos) {
    const g = grupos[grupos.length - 1];
    if (g && g.titulo === m.grupo) g.itens.push(m);
    else grupos.push({ titulo: m.grupo, itens: [m] });
  }

  const menu = (compacto: boolean) => (
    <nav className="menu-nuzda flex-1 overflow-y-auto px-3 py-3">
      {grupos.map((g) => (
        <div key={g.titulo || 'inicio'} className="mb-2">
          {g.titulo && !compacto && (
            <div className="mt-3 mb-1.5 px-2 text-[11px] font-semibold tracking-wider text-white/75 uppercase">{g.titulo}</div>
          )}
          {g.titulo && compacto && <div className="mx-3 my-2 border-t border-white/15" />}
          <div className="space-y-1">
            {g.itens.map((m) => (
              <NavLink
                key={m.rota}
                to={m.rota}
                end={m.rota === '/'}
                onClick={() => setAberto(false)}
                title={compacto ? m.nome : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-2 py-1.5 text-[15px] font-semibold text-white transition ${compacto ? 'justify-center' : ''} ${isActive ? 'bg-white/15 ring-1 ring-white/35' : 'hover:bg-white/10'}`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm" style={{ color: m.cor }}>
                  <m.icone className="h-5 w-5" />
                </span>
                {!compacto && <span className="truncate">{m.nome}</span>}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const marca = (compacto: boolean) => (
    <Link to="/" className={`flex flex-col items-center border-b border-white/15 ${compacto ? 'px-2 py-4' : 'px-4 pt-5 pb-4'}`}>
      <span className={`flex items-center justify-center rounded-full bg-white shadow-md ring-4 ring-white/25 ${compacto ? 'h-12 w-12' : 'h-32 w-32'}`}>
        <img src="/mascote-nuzda.webp" alt="Mascote Nuzda" className={`${compacto ? 'h-10 w-10' : 'h-28 w-28'} object-contain`} />
      </span>
      {!compacto && (
        <div className="mt-3 text-center text-2xl leading-tight text-white">
          <span className="font-extrabold">Nuzda</span> <span className="font-light">Frotas</span>
        </div>
      )}
    </Link>
  );

  const rodape = (compacto: boolean, comRecolher: boolean) => (
    <div className={`flex items-center gap-2 border-t border-white/15 px-3 py-3 text-sm text-white ${compacto ? 'flex-col' : ''}`}>
      <button onClick={sair} className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10" title="Sair">
        <LogOut className="h-4 w-4" />{!compacto && 'Sair'}
      </button>
      <div className="flex-1" />
      {comRecolher && (
        <button onClick={() => setRecolhido(!recolhido)} className="rounded-lg p-1.5 hover:bg-white/10"
          aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} title={recolhido ? 'Expandir menu' : 'Recolher menu'}>
          {recolhido ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      )}
    </div>
  );

  const fundoMenu = 'bg-gradient-to-b from-nuzda-600 via-nuzda-700 to-nuzda-800';

  return (
    <div className="flex h-full">
      {/* Menu lateral (computador) */}
      <aside className={`hidden shrink-0 flex-col transition-all lg:flex ${fundoMenu} ${recolhido ? 'w-[84px]' : 'w-64'}`}>
        {marca(recolhido)}
        {menu(recolhido)}
        {rodape(recolhido, true)}
      </aside>

      {/* Menu em gaveta (celular e tablet) */}
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setAberto(false)} />
          <aside className={`absolute inset-y-0 left-0 flex w-72 flex-col shadow-xl ${fundoMenu}`}>
            <button onClick={() => setAberto(false)} className="absolute top-2 right-2 rounded p-2 text-white hover:bg-white/10" aria-label="Fechar menu">
              <X className="h-5 w-5" />
            </button>
            {marca(false)}
            {menu(false)}
            {rodape(false, false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setAberto(true)} aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1 truncate text-sm text-slate-500">
            <span className="hidden sm:inline">Frigorífico Nuzda / </span>
            <span className="font-semibold text-slate-800">{nomePagina(pathname)}</span>
          </div>
          <Link to="/alertas" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" title="Central de alertas e pendências">
            <Bell className="h-5 w-5" />
            {alertas > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{alertas}</span>
            )}
          </Link>
          <div className="hidden text-right leading-tight sm:block">
            <div className="text-sm font-semibold text-slate-900">{usuario?.nome}</div>
            <div className="text-xs text-slate-500">{usuario ? NOME_PERFIL[usuario.perfil] : ''}</div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-nuzda-600 text-sm font-bold text-white" aria-hidden="true">
            {iniciais(usuario?.nome)}
          </span>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
