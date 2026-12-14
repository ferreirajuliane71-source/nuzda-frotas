// Mesmas regras do banco, repetidas aqui só para dar mensagens amigáveis antes de salvar.

export function normalizarPlaca(placa: string): string {
  return placa.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Aceita o padrão antigo (ABC1234) e o Mercosul (ABC1D23) */
export function placaValida(placa: string): boolean {
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normalizarPlaca(placa));
}

/** Exibe ABC-1234 no padrão antigo e ABC1D23 no Mercosul */
export function exibirPlaca(placa: string): string {
  const p = normalizarPlaca(placa);
  return /^[A-Z]{3}[0-9]{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

export function soNumeros(v: string): string {
  return v.replace(/\D/g, '');
}

export function renavamValido(v: string): boolean {
  return /^[0-9]{9,11}$/.test(soNumeros(v));
}

export function chassiValido(v: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(v.toUpperCase().replace(/[^A-Z0-9]/g, ''));
}

export function cnhValida(v: string): boolean {
  return /^[0-9]{11}$/.test(soNumeros(v));
}

export function telefoneValido(v: string): boolean {
  return /^[0-9]{10,11}$/.test(soNumeros(v));
}

export function formatarTelefone(v: string | null | undefined): string {
  const n = soNumeros(v ?? '');
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return v ?? '';
}

export function emailValido(v: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());
}
