import { test, expect, type Page } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, placaAleatoria, sufixo } from './apoio';

// Fase 4 — Seguros: apólice, veículos e coberturas, parcelas, PDF com conferência, alertas, proposta, comparação e renovação.
test.describe.configure({ mode: 'serial' });

const URL_API = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICO = process.env.E2E_SERVICE_ROLE_KEY ?? '';
const placaA = placaAleatoria();
const placaB = placaAleatoria();
const numero = `AP${sufixo()}${Math.floor(Math.random() * 1000)}`;
const numeroNovo = `${numero}R`;
let urlApolice = '';

function dataBr(diasAPartirDeHoje: number) {
  const hoje = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) + 'T12:00:00Z');
  hoje.setUTCDate(hoje.getUTCDate() + diasAPartirDeHoje);
  return hoje.toISOString().slice(0, 10);
}
const iso2br = (d: string) => d.split('-').reverse().join('/');

/** PDF textual mínimo (como o de uma seguradora), gerado na hora para conter as placas do teste */
function gerarPdf(paginas: string[][]): Buffer {
  const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const objs: string[] = [];
  const kids: number[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  let n = 4;
  for (const linhas of paginas) {
    const conteudo = `BT /F1 11 Tf 14 TL 50 790 Td ${linhas.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`;
    objs[n] = `<< /Length ${Buffer.byteLength(conteudo, 'latin1')} >>\nstream\n${conteudo}\nendstream`;
    objs[n + 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${n} 0 R >>`;
    kids.push(n + 1); n += 2;
  }
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let pdf = '%PDF-1.4\n';
  const pos: number[] = [];
  for (let i = 1; i < objs.length; i++) { pos[i] = Buffer.byteLength(pdf, 'latin1'); pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n${pos.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

async function inserir(tabela: string, dados: Record<string, unknown>) {
  const r = await fetch(`${URL_API}/rest/v1/${tabela}`, {
    method: 'POST',
    headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(dados),
  });
  if (!r.ok) throw new Error(`Falha ao preparar ${tabela}: ${r.status} ${await r.text()}`);
}

async function salvo(page: Page, texto: string | RegExp) {
  const avisos = page.locator('[aria-live="polite"]');
  await expect(avisos).toContainText(texto, { timeout: 10_000 });
}

test.beforeAll(async () => {
  await garantirAdmin();
  await inserir('veiculos', { placa: placaA, marca: 'Volvo', modelo: 'VM 330', tipo_veiculo: 'Caminhão', combustivel: 'diesel_s10', km_atual: 100000 });
  await inserir('veiculos', { placa: placaB, marca: 'Iveco', modelo: 'Tector', tipo_veiculo: 'Caminhão', combustivel: 'diesel_s10', km_atual: 60000 });
});

test('cadastro da apólice com veículo, coberturas, franquias e parcelas', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('link', { name: 'Seguros', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Seguros' })).toBeVisible();
  await page.getByRole('button', { name: 'Nova apólice' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Número da apólice').fill(numero);
  await d.getByLabel('Seguradora').fill('Seguradora Teste');
  await d.getByLabel('Corretora', { exact: true }).fill('Corretora Teste');
  await d.getByLabel('Início da vigência').fill(dataBr(-355));
  await d.getByLabel('Término da vigência').fill(dataBr(10));
  await d.getByLabel('Prêmio total (R$)').fill('1.200,00');
  await d.getByLabel('Quantidade de parcelas').fill('3');
  await d.getByLabel('Vencimento da 1ª parcela').fill(dataBr(-340));
  await d.getByRole('button', { name: 'Cadastrar apólice' }).click();
  await salvo(page, 'Apólice cadastrada.');
  await expect(page.getByRole('heading', { name: `Apólice ${numero}` })).toBeVisible();
  urlApolice = page.url();
  await expect(page.getByText('Faltam 10 dia(s)')).toBeVisible();

  // veículo e coberturas
  await page.getByRole('button', { name: 'Incluir veículo' }).click();
  const dv = page.getByRole('dialog');
  const opcao = await dv.getByLabel('Placa').locator('option', { hasText: placaA }).first().getAttribute('value');
  await dv.getByLabel('Placa').selectOption(opcao!);
  await dv.getByLabel('Valor segurado (R$)').fill('350.000,00');
  await dv.getByLabel('Quilometragem do guincho (km)').fill('500');
  await dv.getByRole('button', { name: 'Incluir veículo' }).click();
  await salvo(page, 'Veículo incluído.');
  await expect(page.getByLabel('Situação: Casco (franquia principal)')).toHaveValue('nao_informada');
  await page.getByLabel('Situação: Casco (franquia principal)').selectOption('contratada');
  await page.getByLabel('Limite: Casco (franquia principal)').fill('350.000,00');
  await page.getByLabel('Franquia: Casco (franquia principal)').fill('8.000,00');
  await page.getByLabel('Situação: Vidros').selectOption('contratada');
  await page.getByLabel('Franquia: Vidros').fill('900,00');
  await page.getByLabel('Situação: Equipamento de refrigeração').selectOption('nao_contratada');
  await page.getByRole('button', { name: /Salvar coberturas/ }).click();
  await salvo(page, 'Coberturas salvas.');

  // parcela paga entra na despesa
  await expect(page.getByRole('row', { name: /1ª/ })).toContainText('R$ 400,00');
  await page.getByRole('row', { name: /1ª/ }).getByRole('button', { name: 'Registrar pagamento' }).click();
  await page.getByRole('dialog').getByLabel('Data do pagamento').fill(dataBr(-340));
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await salvo(page, 'Pagamento registrado.');
  await expect(page.getByText('R$ 400,00').first()).toBeVisible();
});

test('PDF da apólice: leitura gratuita, tela de conferência e atualização só do que foi marcado', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto(urlApolice);
  const pdf = gerarPdf([
    [`APÓLICE Nº ${numero}`, 'Seguradora: Seguradora Teste S.A.  CNPJ 00.000.000/0001-00', 'Corretora: Corretora Teste  SUSEP 1234',
      `Vigência: das 24h de ${iso2br(dataBr(-355))} às 24h de ${iso2br(dataBr(10))}`, 'Prêmio total R$ 1.250,00'],
    [`Veículo placa ${placaA}  Franquia casco R$ 8.000,00`, `Veículo placa ${placaB}  Franquia casco R$ 6.500,00`],
  ]);
  await page.getByLabel('Arquivo PDF da apólice').setInputFiles({ name: 'apolice-teste.pdf', mimeType: 'application/pdf', buffer: pdf });
  const d = page.getByRole('dialog', { name: 'Conferir PDF da apólice' });
  await expect(d.getByRole('row', { name: /Prêmio total/ })).toContainText('R$ 1.250,00', { timeout: 15_000 });
  await expect(d.getByRole('row', { name: /Número da apólice/ })).toContainText('igual');
  await expect(d.getByText(/já vinculada/)).toBeVisible();
  await expect(d.getByText('página 2').first()).toBeVisible();
  await d.getByLabel('Usar Prêmio total do PDF').check();
  await d.getByRole('checkbox', { name: 'vincular a esta apólice' }).check();
  await d.getByRole('button', { name: 'Confirmar conferência' }).click();
  await salvo(page, 'Conferência registrada.');
  await expect(page.getByText('Conferido')).toBeVisible();
  await expect(page.getByText('R$ 1.250,00').first()).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${placaB}`) })).toBeVisible();
});

test('vencimentos: central, alertas, seguro por veículo e Veículo 360', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/seguros');
  await expect(page.getByText('Central de vencimentos')).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(`apólice ${numero}`) })).toContainText('Faltam 10 dia(s)');
  await expect(page.getByText('Média das franquias')).toBeVisible();
  await page.getByRole('tab', { name: 'Seguro por veículo' }).click();
  await expect(page.getByRole('row', { name: new RegExp(placaA) })).toContainText('R$ 8.000,00');
  await page.goto('/alertas');
  await expect(page.getByText(`Seguradora Teste · apólice ${numero}`)).toBeVisible();
  await page.goto('/veiculo-360');
  await page.getByLabel('Buscar placa ou modelo').fill(placaA);
  await page.getByRole('button', { name: new RegExp(placaA) }).click();
  await expect(page.getByRole('link', { name: /Seguradora Teste · até/ })).toBeVisible();
});

test('proposta de renovação: comparação lado a lado, exportação e renovação com histórico', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto(urlApolice);
  await page.getByRole('button', { name: 'Nova proposta' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Seguradora').fill('Seguradora Nova');
  await d.getByLabel('Término da vigência').fill(dataBr(375));
  await d.getByLabel('Prêmio total (R$)').fill('1.100,00');
  await d.getByLabel('Guincho').fill('300 km');
  await d.getByRole('button', { name: 'Cadastrar proposta' }).click();
  await salvo(page, 'Proposta cadastrada.');
  await expect(page.getByRole('heading', { name: 'Comparação de apólice e proposta' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Prêmio total/ })).toContainText('Redução de R$ 150,00');
  // tudo começa "não confirmada" (nada é presumido)
  const secaoA = page.locator('section', { has: page.getByRole('heading', { name: new RegExp(placaA) }) });
  await expect(secaoA.getByRole('row', { name: /Casco/ })).toContainText('Não confirmada');
  await secaoA.getByRole('button', { name: 'Copiar da apólice atual' }).click();
  await salvo(page, 'Valores da apólice atual copiados');
  await expect(secaoA.getByRole('row', { name: /Casco/ })).toContainText('Mantida');
  await secaoA.getByRole('button', { name: 'Preencher coberturas da proposta' }).click();
  await secaoA.getByLabel('Franquia: Casco (franquia principal)').fill('10.000,00');
  await secaoA.getByLabel('Situação: Vidros').selectOption('nao_contratada');
  await secaoA.getByRole('button', { name: /Salvar coberturas/ }).click();
  await salvo(page, 'Coberturas salvas.');
  await secaoA.getByRole('button', { name: 'Fechar preenchimento' }).click();
  await expect(secaoA.getByRole('row', { name: /^Casco/ })).toContainText('Reduzida');
  await expect(secaoA.getByRole('row', { name: /^Vidros/ })).toContainText('Excluída');
  const secaoB = page.locator('section', { has: page.getByRole('heading', { name: new RegExp(placaB) }) });
  await secaoB.getByLabel('Proposta inclui este veículo').click();
  await expect(secaoB.getByText('A proposta não inclui este veículo.')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^comparacao-apolice-.*\.xlsx$/);

  await page.getByRole('button', { name: 'Renovar com esta proposta' }).click();
  const r = page.getByRole('dialog');
  await expect(r.getByLabel('Seguradora')).toHaveValue('Seguradora Nova');
  await r.getByLabel('Número da apólice').fill(numeroNovo);
  await r.getByRole('button', { name: 'Renovar apólice' }).click();
  await salvo(page, 'Apólice renovada.');
  await expect(page.getByRole('heading', { name: `Apólice ${numeroNovo}` })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${placaA}`) })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${placaB}`) })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ver apólice anterior' }).click();
  await expect(page.getByRole('heading', { name: `Apólice ${numero}` })).toBeVisible();
  await expect(page.getByText('Renovada', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: `Renovada pela apólice ${numeroNovo}` })).toBeVisible();
});
