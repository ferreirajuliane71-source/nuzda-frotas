import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, placaAleatoria, sufixo } from './apoio';

// Fase 3 — Checklist semanal pelo link do motorista, pendências e controle semanal.
test.describe.configure({ mode: 'serial' });

const URL_API = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICO = process.env.E2E_SERVICE_ROLE_KEY ?? '';
const placa = placaAleatoria();
const motorista = `Motorista Checklist ${sufixo()}`;
const FOTO = path.join(import.meta.dirname, 'arquivos', 'cupom-teste.jpg');

async function inserir(tabela: string, dados: Record<string, unknown>) {
  const r = await fetch(`${URL_API}/rest/v1/${tabela}`, {
    method: 'POST',
    headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(dados),
  });
  if (!r.ok) throw new Error(`Falha ao preparar ${tabela}: ${r.status} ${await r.text()}`);
}

test.beforeAll(async () => {
  await garantirAdmin();
  await inserir('veiculos', { placa, marca: 'Mercedes', modelo: 'Accelo', tipo_veiculo: 'Caminhão', combustivel: 'diesel_s10',
    km_atual: 80000, bau_refrigerado: true });
  await inserir('motoristas', { nome_completo: motorista });
});

async function escolher(page: Page, rotulo: string, texto: string) {
  const campo = page.getByRole('combobox', { name: rotulo, exact: true });
  const valor = await campo.locator('option', { hasText: texto }).first().getAttribute('value');
  await campo.selectOption(valor!);
}

async function salvo(page: Page, texto: string | RegExp) {
  const avisos = page.locator('[aria-live="polite"]');
  await expect(avisos).toContainText(/\S/, { timeout: 10_000 });
  await expect(avisos).toContainText(texto);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('checklist pelo link: itens do baú, item crítico, fotos e confirmação só depois do servidor', async ({ page, browser }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/abastecimentos?aba=link');
  const url = await page.getByLabel('Endereço do link do motorista').inputValue();

  const ctx = await browser.newContext();
  const m = await ctx.newPage();
  await m.goto(url);
  await m.getByRole('button', { name: /Checklist semanal/ }).click();
  await expect(m.getByText('Escolha a placa para ver os itens do checklist.')).toBeVisible();
  await m.getByRole('button', { name: 'Finalizar checklist' }).click();
  await expect(m.getByText('Escolha o seu nome.')).toBeVisible();

  await m.getByLabel('Procurar nome').fill(motorista.split(' ').pop()!);
  await escolher(m, 'Seu nome', motorista);
  await escolher(m, 'Placa', placa);
  await m.getByLabel('Km do painel').fill('80500');
  // placa com baú refrigerado: 13 itens
  await expect(m.getByText('0 de 13 itens respondidos')).toBeVisible();
  await expect(m.getByRole('group', { name: 'Refrigeração funcionando' })).toBeVisible();

  // responde só alguns e tenta finalizar: avisa quantos faltam
  await m.getByRole('group', { name: 'Estepe' }).getByRole('button', { name: 'Conforme', exact: true }).click();
  await m.getByRole('button', { name: 'Finalizar checklist' }).click();
  await expect(m.getByText('Faltam 12 item(ns) para responder.')).toBeVisible();

  for (const g of await m.getByRole('group').all()) {
    await g.getByRole('button', { name: 'Conforme', exact: true }).click();
  }
  await expect(m.getByText('13 de 13 itens respondidos')).toBeVisible();
  // item crítico não conforme: aviso imediato e descrição obrigatória
  const freios = m.getByRole('group', { name: 'Freios e freio de estacionamento' });
  await freios.getByRole('button', { name: 'Não conforme' }).click();
  await expect(m.getByText('Item crítico: comunique o responsável antes de circular.')).toBeVisible();
  await m.getByRole('group', { name: 'Estepe' }).getByRole('button', { name: 'Não conforme' }).click();
  await m.getByRole('button', { name: 'Finalizar checklist' }).click();
  await expect(m.getByText('Descreva o problema.').first()).toBeVisible();
  await m.getByLabel('Descreva o problema: Freios e freio de estacionamento').fill('Pedal baixo e barulho ao frear');
  await m.getByLabel('Descreva o problema: Estepe').fill('Estepe murcho');
  await m.getByRole('group', { name: 'Baú: limpeza, portas e vedação' }).getByRole('button', { name: 'Não se aplica' }).click();

  await m.getByLabel('Adicionar foto do checklist').setInputFiles(FOTO);
  await expect(m.getByRole('img', { name: 'Foto 1 do checklist' })).toBeVisible();
  await m.getByLabel('Observações gerais').fill('Freio fazendo barulho desde ontem');
  await m.getByRole('button', { name: 'Finalizar checklist' }).click();
  await expect(m.getByRole('heading', { name: 'Checklist enviado!' })).toBeVisible();
  await expect(m.getByText(/2 item\(ns\) não conforme/)).toBeVisible();
  await expect(m.getByText(/Itens críticos: Freios e freio de estacionamento/)).toBeVisible();
  await expect(m.getByText('O envio do checklist não autoriza a circulação do veículo.', { exact: false })).toBeVisible();
  // o motorista não vê valores nem pendências da frota
  await expect(m.getByText('Pendências')).toHaveCount(0);
  await ctx.close();
});

test('painel: controle da semana, detalhe com foto, alertas, pendências e manutenção vinculada', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('link', { name: 'Checklists semanais' }).click();
  await expect(page.getByRole('heading', { name: 'Checklists semanais' })).toBeVisible();
  const linha = page.getByRole('row', { name: new RegExp(placa) });
  await expect(linha.getByText('Item crítico')).toBeVisible();
  await expect(linha.getByText('Em análise')).toBeVisible();
  await linha.getByRole('button', { name: 'Ver' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByText('Pedal baixo e barulho ao frear')).toBeVisible();
  await expect(dlg.getByText('Não se aplica')).toBeVisible();
  const img = dlg.getByRole('img', { name: 'Foto 1 do checklist' });
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  // PDF colorido com as fotos
  const baixando = page.waitForEvent('download');
  await dlg.getByRole('button', { name: 'Exportar PDF com fotos' }).click();
  const pdf = await baixando;
  expect(pdf.suggestedFilename()).toMatch(new RegExp(`^checklist-\\d+-${placa}-.*\\.pdf$`));
  const fs = await import('node:fs/promises');
  const bytes = await fs.readFile((await pdf.path())!);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.toString('latin1')).toContain('/Subtype /Image'); // a foto foi embutida
  await page.keyboard.press('Escape');

  // Sino: marcar como lida tira do número; a central mostra como lido e permite desfazer
  const sino = page.getByRole('button', { name: /^Notificações: \d+ não lida/ });
  const total = Number((await sino.getAttribute('aria-label'))!.match(/\d+/)![0]);
  expect(total).toBeGreaterThan(0);
  await sino.click();
  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await painel.getByRole('button', { name: new RegExp(`^Marcar como lida: Item crítico no checklist ${placa.slice(0, 3)}`) }).first().click();
  await expect(page.getByRole('button', { name: `Notificações: ${total - 1} não lida(s)` })).toBeVisible();
  await painel.getByRole('link', { name: 'Ver todos os alertas' }).click();
  const lida = page.getByRole('row', { name: /Item crítico no checklist/ }).filter({ hasText: 'Lido' });
  await expect(lida).toHaveCount(1);
  await lida.getByRole('button', { name: 'Marcar como não lido' }).click();
  await expect(page.getByRole('button', { name: `Notificações: ${total} não lida(s)` })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: `Notificações: ${total} não lida(s)` })).toBeVisible();
  await page.getByRole('button', { name: 'Marcar todos como lidos' }).click();
  await expect(page.getByRole('button', { name: 'Notificações: 0 não lida(s)' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Notificações: 0 não lida(s)' })).toBeVisible();
  await expect(page.getByText('Item crítico no checklist').first()).toBeVisible();

  await page.goto('/checklists?aba=pendencias');
  const freios = page.getByRole('row', { name: new RegExp(`${placa}.*Freios`) });
  await expect(freios.getByText('Crítica')).toBeVisible();
  await freios.getByRole('button', { name: 'Tratar' }).click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Abrir manutenção' }).click();
  await page.getByRole('dialog').getByLabel('Categoria da manutenção').selectOption('freios');
  await page.getByRole('dialog').getByRole('button', { name: 'Abrir manutenção vinculada' }).click();
  await salvo(page, /Manutenção nº \d+ aberta e vinculada/);
  await expect(page.getByRole('row', { name: new RegExp(`${placa}.*Freios`) }).getByText('Em manutenção')).toBeVisible();

  const estepe = page.getByRole('row', { name: new RegExp(`${placa}.*Estepe`) });
  await estepe.getByRole('button', { name: 'Tratar' }).click();
  await page.getByRole('dialog').getByLabel('Status').selectOption('resolvida');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Descreva o que foi feito (mínimo 5 caracteres).')).toBeVisible();
  await page.getByRole('dialog').getByLabel('O que foi feito').fill('Estepe calibrado na borracharia');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await salvo(page, 'Pendência atualizada.');
  await expect(page.getByRole('row', { name: new RegExp(`${placa}.*Estepe`) })).toHaveCount(0);

  // andamento: sem nada em análise e com manutenção aberta = Programado
  await page.getByRole('tab', { name: 'Controle da semana' }).click();
  await expect(page.getByRole('row', { name: new RegExp(placa) }).getByText('Programado')).toBeVisible();
  await page.getByRole('tab', { name: 'Checklists enviados' }).click();
  await expect(page.getByRole('row', { name: new RegExp(placa) }).first().getByText('Programado')).toBeVisible();

  // a manutenção nasceu com origem checklist
  await page.goto('/manutencoes');
  await expect(page.getByRole('row', { name: new RegExp(placa) }).first()).toBeVisible();
});

test('anexos da manutenção: orçamento em PDF e foto da nota; remover exige motivo', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/manutencoes');
  await page.getByRole('row', { name: new RegExp(placa) }).first().getByRole('button', { name: 'Anexos' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByText('Nenhum anexo.')).toBeVisible();
  await dlg.getByLabel('Descrição').fill('Orçamento da oficina');
  await dlg.getByLabel('Arquivo do anexo').setInputFiles({ name: 'orcamento.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n') });
  await dlg.getByRole('button', { name: 'Anexar' }).click();
  await expect(dlg.getByText('Orçamento da oficina')).toBeVisible();
  await dlg.getByLabel('Tipo').selectOption('nota_fiscal');
  await dlg.getByLabel('Descrição').fill('NF 1234');
  await dlg.getByLabel('Arquivo do anexo').setInputFiles(FOTO);
  await dlg.getByRole('button', { name: 'Anexar' }).click();
  await expect(dlg.getByText('NF 1234')).toBeVisible();
  // o link temporário abre o arquivo
  const href = await dlg.getByRole('link', { name: 'Abrir' }).first().getAttribute('href');
  expect((await page.request.get(href!)).status()).toBe(200);

  await dlg.getByRole('listitem').filter({ hasText: 'NF 1234' }).getByRole('button', { name: 'Remover anexo' }).click();
  const rem = page.getByRole('dialog', { name: 'Remover anexo' });
  await rem.getByRole('button', { name: 'Remover anexo' }).click();
  await expect(page.getByText('Informe o motivo (mínimo 5 caracteres).')).toBeVisible();
  await rem.getByLabel('Motivo da remoção').fill('Nota da manutenção errada');
  await rem.getByRole('button', { name: 'Remover anexo' }).click();
  await expect(page.getByText('NF 1234')).toHaveCount(0);
  await expect(page.getByText('Orçamento da oficina')).toBeVisible();
});
