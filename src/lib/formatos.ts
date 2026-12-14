// Formatação no padrão brasileiro: R$, DD/MM/AAAA, km, litros, decimais com vírgula.

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export const INDISPONIVEL = 'Indisponível';

export function formatarMoeda(v: number | null | undefined): string {
  return v == null || Number.isNaN(v) ? INDISPONIVEL : moeda.format(v).replace(/[\u00a0\u202f]/g, ' ');
}

export function formatarKm(v: number | null | undefined): string {
  return v == null || Number.isNaN(v) ? INDISPONIVEL : `${inteiro.format(v)} km`;
}

export function formatarDecimal(v: number | null | undefined, casas = 2): string {
  if (v == null || Number.isNaN(v)) return INDISPONIVEL;
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(v);
}

export function formatarLitros(v: number | null | undefined): string {
  return v == null || Number.isNaN(v) ? INDISPONIVEL : `${formatarDecimal(v, 2)} L`;
}

/** "2026-12-14" ou ISO com hora -> "14/12/2026" (data de calendário, sem fuso) */
export function formatarData(v: string | null | undefined): string {
  if (!v) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return '—';
  if (v.length > 10) {
    // timestamp: mostrar a data no horário de Brasília
    return new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatarDataHora(v: string | null | undefined): string {
  if (!v) return '—';
  return new Date(v).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

/** Converte texto digitado no padrão brasileiro ("1.234,56") em número. Vazio -> null; inválido -> NaN */
export function lerDecimal(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  if (!/^-?[\d.]*,?\d*$/.test(t)) return NaN;
  const n = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

/** Número -> texto para campo de formulário ("1234,5") */
export function decimalParaCampo(v: number | null | undefined): string {
  return v == null ? '' : String(v).replace('.', ',');
}

/** Hoje no horário de Brasília, formato AAAA-MM-DD */
export function hojeBrasilia(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

/** Dias entre hoje (Brasília) e a data informada; negativo = já passou */
export function diasAte(data: string): number {
  const [a, m, d] = hojeBrasilia().split('-').map(Number);
  const [a2, m2, d2] = data.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a, m - 1, d)) / 86_400_000);
}
