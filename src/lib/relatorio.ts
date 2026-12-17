// Relatórios sob demanda: Excel (.xlsx), PDF e impressão com a identidade Nuzda.
// Tudo é gerado no navegador (bibliotecas gratuitas); nenhuma cópia é guardada no banco.
import type { Row as Linha } from 'write-excel-file/browser';
import { formatarData, formatarDecimal, formatarKm, formatarLitros, formatarMoeda } from './formatos';

export type TipoValor = 'texto' | 'moeda' | 'numero' | 'km' | 'litros' | 'decimal' | 'pct' | 'data';
export type ValorCelula = string | number | null | undefined;

export interface ColunaRel<T> {
  titulo: string;
  valor: (l: T) => ValorCelula;
  tipo?: TipoValor;
  casas?: number;
  /** soma esta coluna na linha de total (padrão: moeda, km e litros) */
  somar?: boolean;
}

export interface SecaoRel<T = never> {
  titulo?: string;
  colunas: ColunaRel<T>[];
  linhas: T[];
  /** mostra linha de total somando as colunas numéricas */
  total?: boolean;
  vazio?: string;
}

export interface Relatorio {
  titulo: string;
  nomeArquivo: string;
  periodo?: string;
  filtros?: string;
  resumo?: [string, string][];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  secoes: SecaoRel<any>[];
  observacao?: string;
}

const NOME_SISTEMA = 'Nuzda Frotas · Frigorífico Nuzda';

export function somaColuna<T>(c: ColunaRel<T>): boolean {
  return c.somar ?? (c.tipo === 'moeda' || c.tipo === 'km' || c.tipo === 'litros');
}

/** Texto da célula como aparece na tela, no PDF e na impressão */
export function textoCelula<T>(c: ColunaRel<T>, v: ValorCelula): string {
  if (v == null || v === '') return '—';
  if (typeof v === 'string') return c.tipo === 'data' ? formatarData(v) : v;
  switch (c.tipo) {
    case 'moeda': return formatarMoeda(v);
    case 'km': return formatarKm(v);
    case 'litros': return formatarLitros(v);
    case 'pct': return `${formatarDecimal(v, c.casas ?? 1)}%`;
    case 'decimal': return formatarDecimal(v, c.casas ?? 2);
    default: return formatarDecimal(v, c.casas ?? 0);
  }
}

/** Totais da seção (null nas colunas que não somam; a primeira coluna recebe "Total") */
export function totaisSecao<T>(s: SecaoRel<T>): (number | string | null)[] {
  return s.colunas.map((c, i) => {
    if (somaColuna(c)) return s.linhas.reduce((t, l) => { const v = c.valor(l); return t + (typeof v === 'number' ? v : 0); }, 0);
    return i === 0 ? 'Total' : null;
  });
}

export function emitidoEm(): string {
  return new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
}

function nomeSeguro(nome: string) {
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

export function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function imagemPng(url: string, lado: number): Promise<{ dados: string; blob: Blob } | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const bmp = await createImageBitmap(await resp.blob());
    const canvas = document.createElement('canvas');
    canvas.width = lado; canvas.height = lado;
    const ctx = canvas.getContext('2d')!;
    const escala = Math.min(lado / bmp.width, lado / bmp.height);
    ctx.drawImage(bmp, (lado - bmp.width * escala) / 2, (lado - bmp.height * escala) / 2, bmp.width * escala, bmp.height * escala);
    bmp.close();
    const dados = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    return blob ? { dados, blob } : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Excel (.xlsx)
// ---------------------------------------------------------------------------
const FORMATO: Partial<Record<TipoValor, string>> = {
  moeda: '"R$" #,##0.00', km: '#,##0" km"', litros: '#,##0.00" L"', decimal: '#,##0.00', numero: '#,##0', pct: '0.0"%"',
};

export async function baixarXlsx(r: Relatorio) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const linhas: Linha[] = [];
  const largura = Math.max(2, ...r.secoes.map((s) => s.colunas.length));
  const azul = '#226CCA';
  linhas.push([{ value: r.titulo, fontWeight: 'bold', fontSize: 16, textColor: azul, columnSpan: largura }] as Linha);
  linhas.push([{ value: NOME_SISTEMA, textColor: '#475569', columnSpan: largura }] as Linha);
  if (r.periodo) linhas.push([{ value: `Período: ${r.periodo}`, columnSpan: largura }] as Linha);
  if (r.filtros) linhas.push([{ value: `Filtros: ${r.filtros}`, columnSpan: largura }] as Linha);
  linhas.push([{ value: `Emitido em ${emitidoEm()}`, textColor: '#475569', columnSpan: largura }] as Linha);
  linhas.push([] as Linha);
  if (r.resumo?.length) {
    for (const [k, v] of r.resumo) linhas.push([{ value: k, fontWeight: 'bold' }, { value: v }] as Linha);
    linhas.push([] as Linha);
  }
  for (const s of r.secoes) {
    if (s.titulo) linhas.push([{ value: s.titulo, fontWeight: 'bold', fontSize: 13, textColor: azul, columnSpan: largura }] as Linha);
    linhas.push(s.colunas.map((c) => ({ value: c.titulo, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: azul, wrap: true })) as Linha);
    if (!s.linhas.length) linhas.push([{ value: s.vazio ?? 'Nenhum registro no período.', textColor: '#64748B', columnSpan: s.colunas.length }] as Linha);
    for (const l of s.linhas) {
      linhas.push(s.colunas.map((c) => {
        const v = c.valor(l);
        if (v == null || v === '') return null;
        if (c.tipo === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
          return { value: new Date(`${v.slice(0, 10)}T12:00:00`), type: Date, format: 'dd/mm/yyyy' };
        }
        if (typeof v === 'number') return { value: v, type: Number, format: FORMATO[c.tipo ?? 'numero'] ?? '#,##0.##' };
        return { value: String(v), wrap: String(v).length > 40 };
      }) as Linha);
    }
    if (s.total && s.linhas.length) {
      linhas.push(totaisSecao(s).map((v, i) => (v == null ? null : typeof v === 'number'
        ? { value: v, type: Number, format: FORMATO[s.colunas[i].tipo ?? 'numero'] ?? '#,##0.##', fontWeight: 'bold', topBorderStyle: 'thin' }
        : { value: v, fontWeight: 'bold', topBorderStyle: 'thin' })) as Linha);
    }
    linhas.push([] as Linha);
  }
  if (r.observacao) linhas.push([{ value: r.observacao, textColor: '#475569', columnSpan: largura, wrap: true }] as Linha);
  const larguras = Array.from({ length: largura }, (_, i) => {
    const maior = Math.max(10, ...r.secoes.map((s) => {
      const c = s.colunas[i];
      if (!c) return 0;
      return Math.max(c.titulo.length, ...s.linhas.slice(0, 300).map((l) => textoCelula(c, c.valor(l)).length));
    }));
    return { width: Math.min(60, maior + 2) };
  });
  const blob = await writeXlsxFile(linhas as Linha[], { columns: larguras, sheet: 'Relatório', dateFormat: 'dd/mm/yyyy' }).toBlob();
  baixarArquivo(blob, `${nomeSeguro(r.nomeArquivo)}.xlsx`);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
type RGB = [number, number, number];
const AZUL: RGB = [34, 108, 202];
const CINZA: RGB = [100, 116, 139];

export async function gerarPdf(r: Relatorio): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const paisagem = Math.max(...r.secoes.map((s) => s.colunas.length)) > 7;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: paisagem ? 'landscape' : 'portrait' });
  const L = doc.internal.pageSize.getWidth();
  const A = doc.internal.pageSize.getHeight();
  const M = 12;
  const mascote = await imagemPng('/mascote-nuzda-128.webp', 160);

  doc.setFillColor(...AZUL);
  doc.rect(0, 0, L, 28, 'F');
  if (mascote) {
    doc.setFillColor(255, 255, 255);
    doc.circle(M + 9, 14, 10, 'F');
    doc.addImage(mascote.dados, 'PNG', M + 2, 7, 14, 14);
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.text(NOME_SISTEMA.toUpperCase(), M + 24, 11);
  doc.setFontSize(15);
  doc.text(doc.splitTextToSize(r.titulo, L - M - 30)[0], M + 24, 19.5);
  let y = 35;
  doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  const linhaInfo = [r.periodo && `Período: ${r.periodo}`, r.filtros && `Filtros: ${r.filtros}`, `Emitido em ${emitidoEm()}`].filter(Boolean).join('   ·   ');
  const info = doc.splitTextToSize(linhaInfo, L - 2 * M);
  doc.text(info, M, y);
  y += info.length * 4.5 + 2;

  if (r.resumo?.length) {
    const porLinha = paisagem ? 5 : 4;
    const w = (L - 2 * M - (porLinha - 1) * 3) / porLinha;
    r.resumo.forEach(([k, v], i) => {
      const x = M + (i % porLinha) * (w + 3);
      const yy = y + Math.floor(i / porLinha) * 17;
      doc.setFillColor(240, 246, 255); doc.setDrawColor(203, 222, 247);
      doc.roundedRect(x, yy, w, 14, 2, 2, 'FD');
      doc.setTextColor(...CINZA); doc.setFontSize(7.5); doc.text(doc.splitTextToSize(k, w - 4)[0], x + 2.5, yy + 5);
      doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
      doc.text(doc.splitTextToSize(v, w - 4)[0], x + 2.5, yy + 11);
      doc.setFont('helvetica', 'normal');
    });
    y += Math.ceil(r.resumo.length / porLinha) * 17 + 2;
  }

  for (const s of r.secoes) {
    if (y > A - 30) { doc.addPage(); y = 16; }
    if (s.titulo) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...AZUL);
      doc.text(s.titulo, M, y + 2);
      y += 5;
    }
    const numerica = s.colunas.map((c) => c.tipo && c.tipo !== 'texto' && c.tipo !== 'data');
    const tot = s.total && s.linhas.length ? totaisSecao(s) : null;
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 14 },
      head: [s.colunas.map((c) => c.titulo)],
      body: s.linhas.length ? s.linhas.map((l) => s.colunas.map((c) => textoCelula(c, c.valor(l))))
        : [[{ content: s.vazio ?? 'Nenhum registro no período.', colSpan: s.colunas.length, styles: { textColor: CINZA, halign: 'center' } }]],
      foot: tot ? [tot.map((v, i) => (v == null ? '' : typeof v === 'number' ? textoCelula(s.colunas[i], v) : v))] : undefined,
      showFoot: 'lastPage',
      styles: { font: 'helvetica', fontSize: 8.2, cellPadding: 1.6, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.15, overflow: 'linebreak' },
      headStyles: { fillColor: AZUL, textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [226, 236, 250], textColor: [15, 23, 42], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 249, 253] },
      columnStyles: Object.fromEntries(numerica.map((n, i) => [i, n ? { halign: 'right' as const } : {}])),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  if (r.observacao) {
    if (y > A - 20) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
    doc.text(doc.splitTextToSize(r.observacao, L - 2 * M), M, y);
  }
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
    doc.text(`${NOME_SISTEMA} · ${r.titulo}`, M, A - 6);
    doc.text(`Página ${p} de ${total}`, L - M, A - 6, { align: 'right' });
  }
  return doc.output('blob');
}

export async function baixarPdf(r: Relatorio) {
  baixarArquivo(await gerarPdf(r), `${nomeSeguro(r.nomeArquivo)}.pdf`);
}
