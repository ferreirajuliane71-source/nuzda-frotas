// Peças visuais do painel escuro (visão geral e Veículo 360).
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export function Kpi({ titulo, valor, unidade, dica, cor, destaque, link }:
  { titulo: string; valor: ReactNode; unidade?: string; dica?: ReactNode; cor?: 'verde' | 'amarelo' | 'vermelho'; destaque?: boolean; link?: string }) {
  const corDica = cor === 'verde' ? 'text-green-600' : cor === 'amarelo' ? 'text-amber-400' : cor === 'vermelho' ? 'text-red-400' : 'text-slate-500';
  const corpo = (
    <div className={`h-full rounded-2xl border bg-painel px-4 py-3 transition ${destaque ? 'border-nuzda-500 ring-1 ring-nuzda-500' : 'border-slate-200 hover:border-nuzda-300'}`}>
      <div className="text-[13px] text-slate-500">{titulo}</div>
      <div className="mt-1 text-[21px] leading-tight sm:text-[26px] font-extrabold text-slate-900">{valor}{unidade && <span className="ml-1 text-sm font-semibold text-slate-500">{unidade}</span>}</div>
      {dica && <div className={`mt-0.5 text-xs ${corDica}`}>{dica}</div>}
    </div>
  );
  return link ? <Link to={link} className="block h-full">{corpo}</Link> : corpo;
}

export function Painel({ titulo, descricao, children, acoes, className = '' }:
  { titulo: string; descricao?: string; children: ReactNode; acoes?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-painel px-4 py-4 sm:px-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[13px] font-bold tracking-wide text-slate-900 uppercase">{titulo}</h3>
          {descricao && <p className="text-xs text-slate-500">{descricao}</p>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  );
}

/** Linha de ranking: nome, detalhe, valor e barra proporcional */
export function LinhaRanking({ nome, detalhe, valor, pct, cor = 'azul', link }:
  { nome: string; detalhe?: string; valor: ReactNode; pct: number; cor?: 'azul' | 'amarelo' | 'vermelho'; link?: string }) {
  const barra = cor === 'vermelho' ? 'from-red-500 to-red-400' : cor === 'amarelo' ? 'from-amber-500 to-amber-400' : 'from-nuzda-600 to-[#5aa8ff]';
  const corpo = (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2.5 gap-y-1 py-1 text-[13px]">
      <b className="font-bold text-slate-900">{nome}</b>
      <span className="truncate text-slate-500">{detalhe}</span>
      <b className="font-bold whitespace-nowrap text-slate-900">{valor}</b>
      <div className="col-span-3 h-1.5 overflow-hidden rounded-full bg-[#16335e]">
        <div className={`h-full rounded-full bg-gradient-to-r ${barra}`} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
  return link ? <Link to={link} className="block rounded-lg px-1 hover:bg-slate-50">{corpo}</Link> : corpo;
}

/** Gráfico de barras (valor do dia) com linha do acumulado */
export function GraficoDiario({ valores, rotulos, formatar, destaque }:
  { valores: number[]; rotulos: string[]; formatar: (n: number) => string; destaque?: number }) {
  const max = Math.max(1, ...valores);
  const acum: number[] = [];
  valores.reduce((a, v, i) => (acum[i] = a + v), 0);
  const total = Math.max(1, acum[acum.length - 1] ?? 1);
  const n = Math.max(1, valores.length);
  return (
    <div>
      <div className="relative flex h-48 items-end gap-[3px] border-b border-slate-200 pt-2">
        {valores.map((v, i) => (
          <div key={i} title={`${rotulos[i]}: ${formatar(v)}`}
            className={`flex-1 rounded-t ${i === destaque ? 'bg-[#7cc0ff]' : 'bg-gradient-to-b from-[#3d8bf0] to-[#1f5fb8]'}`}
            style={{ height: `${v ? Math.max(2, (v / max) * 92) : 0}%` }} />
        ))}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${n * 10} 100`} preserveAspectRatio="none" aria-hidden="true">
          <polyline fill="none" stroke="#34d399" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
            points={acum.map((v, i) => `${i * 10 + 5},${100 - (v / total) * 94}`).join(' ')} />
        </svg>
      </div>
      <div className="mt-1 flex gap-[3px] text-[10px] text-slate-500">
        {rotulos.map((r, i) => <span key={i} className="flex-1 text-center">{n > 16 && i % 2 ? '' : r}</span>)}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#3d8bf0]" />Valor do dia</span>
        <span><i className="mr-1 inline-block h-0.5 w-4 bg-[#34d399] align-middle" />Acumulado (total {formatar(total === 1 && !acum.length ? 0 : acum[acum.length - 1] ?? 0)})</span>
      </div>
    </div>
  );
}

/** Rosca com legenda */
export function Rosca({ partes, centro, subcentro, formatar }:
  { partes: { nome: string; valor: number; cor: string }[]; centro: string; subcentro: string; formatar: (n: number) => string }) {
  const total = partes.reduce((t, p) => t + p.valor, 0);
  let ac = 0;
  const grad = total ? partes.map((p) => { const ini = ac; ac += (p.valor / total) * 100; return `${p.cor} ${ini}% ${ac}%`; }).join(',') : '#1d3a66 0 100%';
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="grid h-32 w-32 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${grad})` }}>
        <div className="grid h-20 w-20 place-items-center rounded-full bg-painel text-center text-lg leading-tight font-extrabold text-slate-900">
          <span>{centro}<span className="block text-[10.5px] font-medium text-slate-500">{subcentro}</span></span>
        </div>
      </div>
      <div className="grid min-w-[180px] flex-1 gap-1.5 text-[13px]">
        {partes.map((p) => (
          <div key={p.nome} className="flex items-center gap-2">
            <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.cor }} />
            <span className="text-slate-700">{p.nome}</span>
            <b className="ml-auto whitespace-nowrap text-slate-900">{formatar(p.valor)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Barras por mês: várias séries lado a lado ou empilhadas, com legenda */
export function GraficoBarras({ rotulos, series, formatar, empilhado, altura = 'h-48' }:
  { rotulos: string[]; series: { nome: string; cor: string; valores: number[] }[]; formatar: (n: number) => string; empilhado?: boolean; altura?: string }) {
  const totais = rotulos.map((_, i) => series.reduce((t, s) => t + (s.valores[i] ?? 0), 0));
  const max = Math.max(1, ...(empilhado ? totais : series.flatMap((s) => s.valores)));
  const vazio = totais.every((t) => t === 0);
  return (
    <div>
      <div className={`relative flex ${altura} items-end gap-1.5 border-b border-slate-200 pt-2`}>
        {vazio && <div className="absolute inset-0 grid place-items-center text-sm text-slate-500">Sem lançamentos no período.</div>}
        {rotulos.map((r, i) => (
          <div key={r} className={`flex h-full flex-1 items-end ${empilhado ? 'flex-col-reverse justify-start' : 'gap-0.5'}`}
            title={`${r}: ${series.map((s) => `${s.nome} ${formatar(s.valores[i] ?? 0)}`).join(' · ')}`}>
            {series.map((s) => {
              const v = s.valores[i] ?? 0;
              return <div key={s.nome} className={empilhado ? 'w-full first:rounded-b-none last:rounded-t' : 'flex-1 rounded-t'}
                style={{ background: s.cor, height: `${v ? Math.max(1.5, (v / max) * 94) : 0}%` }} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 text-[10px] text-slate-500">
        {rotulos.map((r, i) => <span key={r} className="flex-1 truncate text-center">{rotulos.length > 14 && i % 2 ? '' : r}</span>)}
      </div>
      {series.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
          {series.map((s) => <span key={s.nome}><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: s.cor }} />{s.nome}</span>)}
        </div>
      )}
    </div>
  );
}
