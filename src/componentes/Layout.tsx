import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router';
import { FlaskConical, KeyRound, LogOut, Menu, X } from 'lucide-react';
import { MODULOS, type Modulo } from '../lib/modulos';
import { useAuth } from '../lib/auth';
import { NOME_PERFIL } from '../lib/tipos';
import { SinoAlertas } from './SinoAlertas';
import { TrocarSenha } from './TrocarSenha';
import { useSituacaoDemo } from '../lib/demonstracao';

/** Nome da página atual (aparece no topo do celular). */
function nomePagina(caminho: string): string {
  if (caminho === '/alertas') return 'Alertas';
  const m = MODULOS.filter((x) => x.rota !== '/' && caminho.startsWith(x.rota))[0];
  return m ? m.nome : 'Visão geral';
}

function iniciais(nome?: string) {
  const p = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?';
}

/** Visual escuro (aprovado em 17/12/2026): topo com mascote e abas dos módulos, sem menu lateral. */
export function Layout() {
  const { usuario, sair } = useAuth();
  const { pathname } = useLocation();
  const [aberto, setAberto] = useState(false);
  const [trocarSenha, setTrocarSenha] = useState(false);
  const demo = useSituacaoDemo();
  const modulos = MODULOS.filter((m) => usuario && m.perfis.includes(usuario.perfil));

  const aba = (m: Modulo, gaveta: boolean) => (
    <NavLink key={m.rota} to={m.rota} end={m.rota === '/'} onClick={() => setAberto(false)}
      className={({ isActive }) => `flex items-center gap-2 rounded-xl border px-3.5 font-semibold transition ${gaveta ? 'py-3 text-[15px]' : 'py-2 text-[13.5px]'} ${isActive
        ? 'border-nuzda-500 bg-[#123667] text-white' : 'border-slate-200 bg-painel text-slate-700 hover:border-nuzda-300 hover:text-slate-900'}`}>
      <m.icone className="h-4 w-4 shrink-0" style={{ color: m.corEscura ?? m.cor }} aria-hidden="true" />
      <span>{m.nome}</span>
    </NavLink>
  );

  return (
    <div className="min-h-full">
      <header className="nao-imprimir mx-auto max-w-[1400px] px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <button className="rounded-lg border border-slate-200 bg-painel p-2 text-slate-700 lg:hidden" onClick={() => setAberto(true)} aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fff] sm:h-14 sm:w-14">
              <img src="/mascote-nuzda-128.webp" alt="Mascote Nuzda" className="h-10 w-10 object-contain sm:h-12 sm:w-12" />
            </span>
            <span className="min-w-0">
              <span className="eyebrow block">Frigorífico Nuzda · Frota</span>
              <span className="block truncate text-xl font-extrabold leading-tight text-slate-900 sm:text-2xl">Nuzda Frotas<span className="hidden font-medium text-slate-500 sm:inline lg:hidden"> · {nomePagina(pathname)}</span></span>
            </span>
          </Link>
          <div className="flex-1" />
          <SinoAlertas />
          <button type="button" onClick={() => setTrocarSenha(true)} title="Trocar minha senha" aria-label="Minha conta: trocar minha senha"
            className="hidden items-center gap-2 rounded-full border border-slate-200 bg-painel py-1 pr-1 pl-3 text-left hover:border-nuzda-300 sm:flex">
            <span className="h-2 w-2 rounded-full bg-green-600" aria-hidden="true" />
            <span className="text-right leading-tight">
              <span className="block text-[13px] font-semibold text-slate-900">{usuario?.nome}</span>
              <span className="block text-[11px] text-slate-500">{usuario ? NOME_PERFIL[usuario.perfil] : ''}</span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-nuzda-600 text-xs font-bold text-white" aria-hidden="true">{iniciais(usuario?.nome)}</span>
          </button>
          <button onClick={sair} className="hidden rounded-xl border border-slate-200 bg-painel p-2 text-slate-700 hover:border-nuzda-300 lg:block" title="Sair" aria-label="Sair">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
        <nav className="mt-4 hidden flex-wrap gap-2 lg:flex" aria-label="Módulos">{modulos.map((m) => aba(m, false))}</nav>
      </header>

      {/* Menu em gaveta (celular e tablet) */}
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setAberto(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-80 max-w-[88vw] flex-col gap-2 overflow-y-auto border-r border-slate-200 bg-fundo p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-lg font-extrabold text-slate-900">Módulos</span>
              <button onClick={() => setAberto(false)} className="rounded-lg p-2 text-slate-700 hover:bg-slate-100" aria-label="Fechar menu"><X className="h-5 w-5" /></button>
            </div>
            <nav className="grid gap-2" aria-label="Módulos">{modulos.map((m) => aba(m, true))}</nav>
            <div className="mt-auto border-t border-slate-200 pt-3 text-sm text-slate-600">
              <div className="font-semibold text-slate-900">{usuario?.nome}</div>
              <div>{usuario ? NOME_PERFIL[usuario.perfil] : ''}</div>
              <button onClick={() => { setAberto(false); setTrocarSenha(true); }} className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-800"><KeyRound className="h-4 w-4" />Trocar minha senha</button>
              <button onClick={sair} className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-800"><LogOut className="h-4 w-4" />Sair</button>
            </div>
          </aside>
        </div>
      )}

      <main className="mx-auto min-w-0 max-w-[1400px] px-4 pt-5 pb-10 sm:px-6 lg:px-8">
        {demo?.carregados && (
          <div role="status" className="nao-imprimir mb-4 flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><b>Dados de demonstração no sistema</b> (placas DEM1A01, DEM2B02 e DEM3C03, motoristas "Motorista Demonstração" e apólices DEMO-…). São fictícios e serão removidos antes da implantação.</span>
          </div>
        )}
        <Outlet />
      </main>
      <TrocarSenha aberto={trocarSenha} aoFechar={() => setTrocarSenha(false)} />
    </div>
  );
}
