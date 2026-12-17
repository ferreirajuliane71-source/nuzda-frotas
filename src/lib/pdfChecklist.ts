// PDF colorido de um checklist, com as fotos. Gerado no próprio navegador (jsPDF, gratuito); nada é enviado a serviço externo.
import { formatarData, formatarKm } from './formatos';
import { exibirPlaca } from './validacoes';
import { ANDAMENTO_CHECKLIST, RESPOSTAS_CHECKLIST, STATUS_PENDENCIA } from './rotulos';

export interface DadosPdfChecklist {
  numero: number; placa: string; motorista: string; data: string; km: number; enviadoEm: string;
  observacoes: string | null; andamento: string; cancelado: boolean;
  nao_conformes: number; criticos: number;
  respostas: { grupo: string; item_descricao: string; critico: boolean; resposta: string; descricao: string | null; pendencia?: string | null }[];
  fotos: string[]; // links assinados das fotos
}

type RGB = [number, number, number];
const AZUL: RGB = [34, 108, 202]; // #226CCA
const VERDE: RGB = [22, 163, 74];
const AMARELO: RGB = [217, 119, 6];
const VERMELHO: RGB = [220, 38, 38];
const CINZA: RGB = [100, 116, 139];
const COR_ANDAMENTO: Record<string, RGB> = { em_analise: AMARELO, programado: AZUL, realizado: VERDE };

/** Baixa uma imagem e devolve em JPEG (data URL), reduzida para no máximo `max` px no lado maior. */
async function imagemJpeg(url: string, max: number): Promise<{ dados: string; l: number; a: number }> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('Não foi possível baixar uma das fotos do checklist.');
  const blob = await resp.blob();
  const bmp = await createImageBitmap(blob);
  const escala = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return { dados: canvas.toDataURL('image/jpeg', 0.85), l: canvas.width, a: canvas.height };
}

export async function gerarPdfChecklist(d: DadosPdfChecklist): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = doc.internal.pageSize.getWidth();
  const A = doc.internal.pageSize.getHeight();
  const M = 14;

  // Cabeçalho azul com o mascote
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, L, 30, 'F');
  try {
    const mascote = await imagemJpeg('/mascote-nuzda-128.webp', 256);
    doc.setFillColor(255, 255, 255);
    doc.circle(M + 9, 15, 10, 'F');
    doc.addImage(mascote.dados, 'JPEG', M + 2, 8, 14, 14);
  } catch { /* sem mascote o PDF sai igual */ }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('FRIGORÍFICO NUZDA · FROTA', M + 24, 12);
  doc.setFontSize(16);
  doc.text(`Checklist nº ${d.numero} · ${exibirPlaca(d.placa)}`, M + 24, 21);

  // Faixa de andamento
  let y = 38;
  const corAnd = d.cancelado ? CINZA : COR_ANDAMENTO[d.andamento] ?? CINZA;
  const textoAnd = d.cancelado ? 'Cancelado' : ANDAMENTO_CHECKLIST[d.andamento] ?? '';
  doc.setFontSize(10);
  const selo = (x: number, cor: RGB, texto: string) => {
    const w = doc.getTextWidth(texto) + 8;
    doc.setFillColor(...cor);
    doc.roundedRect(x, y - 5, w, 8, 2, 2, 'F');
    doc.text(texto, x + 4, y + 0.4);
    return x + w + 4;
  };
  const corRes = d.criticos > 0 ? VERMELHO : d.nao_conformes > 0 ? AMARELO : VERDE;
  const textoRes = d.criticos > 0 ? `${d.criticos} item(ns) crítico(s)` : d.nao_conformes > 0 ? `${d.nao_conformes} não conforme(s)` : 'Sem problemas';
  selo(selo(M, corAnd, `Andamento: ${textoAnd}`), corRes, textoRes);

  // Dados gerais
  y += 10;
  const info: [string, string][] = [['Data', formatarData(d.data)], ['Motorista', d.motorista], ['Km', formatarKm(d.km)], ['Enviado em', d.enviadoEm]];
  const col = (L - 2 * M) / 4;
  info.forEach(([r, v], i) => {
    doc.setTextColor(...CINZA); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(r, M + i * col, y);
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
    doc.text(doc.splitTextToSize(v, col - 3), M + i * col, y + 5);
  });
  y += 13;

  // Itens
  const corResposta = (r: (typeof d.respostas)[number]): RGB =>
    r.resposta === 'conforme' ? VERDE : r.resposta === 'nao_conforme' ? (r.critico ? VERMELHO : AMARELO) : CINZA;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 16 },
    head: [['Grupo', 'Item', 'Resposta', 'Descrição / tratamento']],
    body: d.respostas.map((r) => [
      r.grupo,
      r.item_descricao + (r.critico ? '  (crítico)' : ''),
      RESPOSTAS_CHECKLIST[r.resposta] ?? r.resposta,
      [r.descricao, r.pendencia ? `Pendência: ${STATUS_PENDENCIA[r.pendencia] ?? r.pendencia}` : null].filter(Boolean).join('\n') || '—',
    ]),
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: AZUL, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 252] },
    columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 70 }, 2: { cellWidth: 28, halign: 'center', fontStyle: 'bold' } },
    didParseCell: (h) => {
      if (h.section === 'body' && h.column.index === 2) {
        h.cell.styles.fillColor = corResposta(d.respostas[h.row.index]);
        h.cell.styles.textColor = [255, 255, 255];
      }
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  const novaPaginaSe = (altura: number) => { if (y + altura > A - 16) { doc.addPage(); y = 18; } };

  if (d.observacoes) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
    const linhas = doc.splitTextToSize(`Observações do motorista: ${d.observacoes}`, L - 2 * M);
    novaPaginaSe(linhas.length * 5);
    doc.text(linhas, M, y);
    y += linhas.length * 5 + 4;
  }

  // Fotos (2 por linha)
  if (d.fotos.length) {
    novaPaginaSe(105); // título junto com a primeira linha de fotos
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...AZUL);
    doc.text(`Fotos (${d.fotos.length})`, M, y);
    y += 4;
    const larg = (L - 2 * M - 6) / 2;
    for (let i = 0; i < d.fotos.length; i += 2) {
      const par = await Promise.all(d.fotos.slice(i, i + 2).map((u) => imagemJpeg(u, 1400)));
      const alt = Math.min(95, Math.max(...par.map((f) => (larg * f.a) / f.l)));
      novaPaginaSe(alt + 8);
      par.forEach((f, j) => {
        const w = Math.min(larg, (alt * f.l) / f.a);
        const h = (w * f.a) / f.l;
        const x = M + j * (larg + 6) + (larg - w) / 2;
        doc.addImage(f.dados, 'JPEG', x, y, w, h);
        doc.setDrawColor(226, 232, 240); doc.rect(x, y, w, h);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...CINZA);
        doc.text(`Foto ${i + j + 1}`, M + j * (larg + 6), y + alt + 4);
      });
      y += alt + 9;
    }
  }

  // Rodapé
  const total = doc.getNumberOfPages();
  const geradoEm = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...CINZA);
    doc.text(`Nuzda Frotas · gerado em ${geradoEm}`, M, A - 8);
    doc.text(`Página ${p} de ${total}`, L - M, A - 8, { align: 'right' });
  }
  return doc.output('blob');
}

export function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
