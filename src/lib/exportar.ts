// Exportação simples, sem serviço externo: planilha CSV (abre no Excel) e impressão/PDF pelo navegador.

export type Coluna<T> = { titulo: string; valor: (l: T) => string | number | null | undefined };

function celula(v: string | number | null | undefined): string {
  if (v == null) return '';
  const t = typeof v === 'number' ? String(v).replace('.', ',') : v;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Monta o CSV no padrão brasileiro (separador ";", vírgula decimal) */
export function gerarCsv<T>(colunas: Coluna<T>[], linhas: T[]): string {
  const cab = colunas.map((c) => celula(c.titulo)).join(';');
  const corpo = linhas.map((l) => colunas.map((c) => celula(c.valor(l))).join(';'));
  return [cab, ...corpo].join('\r\n');
}

export function baixarCsv<T>(nomeArquivo: string, colunas: Coluna<T>[], linhas: T[]) {
  const blob = new Blob(['﻿' + gerarCsv(colunas, linhas)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo.endsWith('.csv') ? nomeArquivo : `${nomeArquivo}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
