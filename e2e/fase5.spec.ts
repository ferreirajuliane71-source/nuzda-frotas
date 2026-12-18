import fs from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, placaAleatoria, sufixo } from './apoio';

// Fase 5 — Gestão gerencial: visão geral com filtros, controle de despesas, central de alertas e relatórios com exportação.
test.describe.configure({ mode: 'serial' });

const URL_API = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICO = process.env.E2E_SERVICE_ROLE_KEY ?? '';
const placa = placaAleatoria();
const MANUT = { email: `manut5.${sufixo().toLowerCase()}@nuzdafrotas.local`, senha: 'SenhaTeste#123' };
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dia = (n: number) => `${hoje.slice(0, 8)}${String(n).padStart(2, '0')}`;

async function api(caminho: string, dados: unknown) {
  const r = await fetch(`${URL_API}${caminho}`, {
    method: 'POST',
    headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(dados),
  });
  if (!r.ok) throw new Error(`Falha ao preparar ${caminho}: ${r.status} ${await r.text()}`);
  return r.json();
}

test.beforeAll(async () => {
  await garantirAdmin();
  const [v] = await api('/rest/v1/veiculos', { placa, marca: 'Volvo', modelo: 'FH 540', tipo_veiculo: 'Caminhão', combustivel: 'diesel_s10', km_atual: 1000 });
  // dois tanques cheios no mês: 500 km com 100 L = 5 km/L; R$ 600 + R$ 600 de combustível
  await api('/rest/v1/abastecimentos', [
    { veiculo_id: v.id, data: dia(1), km: 1000, combustivel: 'diesel_s10', litros: 100, valor_litro: 6, valor_total: 600, tanque_cheio: true },
    { veiculo_id: v.id, data: dia(1) < hoje ? hoje : dia(1), km: 1500, combustivel: 'diesel_s10', litros: 100, valor_litro: 6, valor_total: 600, tanque_cheio: true },
  ]);
  await api('/rest/v1/manutencoes', { veiculo_id: v.id, data_identificacao: hoje, tipo: 'corretiva', categoria: 'freios',
    descricao_problema: 'Freio fazendo barulho', prioridade: 'alta', valor_orcado: 800 });
  await api('/auth/v1/admin/users', { email: MANUT.email, password: MANUT.senha, email_confirm: true,
    user_metadata: { nome: 'Manutenção Fase 5' }, app_metadata: { perfil: 'manutencao' } });
});

async function escolher(page: Page, rotulo: string, texto: string) {
  const campo = page.getByRole('combobox', { name: rotulo, exact: true });
  const valor = await campo.locator('option', { hasText: texto }).first().getAttribute('value');
  await campo.selectOption(valor!);
}

async function baixar(page: Page, botao: string) {
  const d = page.waitForEvent('download');
  await page.getByRole('button', { name: botao, exact: true }).click();
  const arq = await d;
  return { nome: arq.suggestedFilename(), bytes: await fs.readFile((await arq.path())!) };
}

test('visão geral: indicadores de operação e de custos, gráficos e filtros', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await expect(page.getByRole('heading', { name: 'Situação da frota agora' })).toBeVisible();
  for (const k of ['Veículos cadastrados', 'Disponíveis', 'Manutenções pendentes', 'Trocas de óleo vencidas', 'Checklists pendentes na semana',
    'Seguros vencidos', 'Custo total da frota', 'Manutenção preventiva', 'Custo médio por veículo', 'Quilometragem percorrida', 'Consumo médio', 'Custo por km rodado']) {
    await expect(page.locator('section').getByText(k, { exact: true }).first()).toBeVisible();
  }
  for (const g of ['Evolução mensal dos custos', 'Despesas por categoria', 'Despesas por veículo', 'Consumo médio por caminhão',
    'Manutenção preventiva x corretiva', 'Evolução dos gastos com abastecimento', 'Comparativo mensal de despesas']) {
    await expect(page.getByRole('heading', { name: g })).toBeVisible();
  }
  // filtro pela placa: custo = 1.200 de combustível, 500 km, 5 km/L
  await escolher(page, 'Placa', placa);
  await expect(page.getByText(`placa ${placa}`)).toBeVisible();
  const kpi = (t: string) => page.locator('section').getByText(t, { exact: true }).first().locator('..');
  await expect(kpi('Custo total da frota')).toContainText('R$ 1.200,00');
  await expect(kpi('Consumo médio')).toContainText('5,00');
  await expect(kpi('Quilometragem percorrida')).toContainText('500');
  await expect(kpi('Custo por km rodado')).toContainText('R$ 2,40');
  await expect(kpi('Manutenções pendentes')).toContainText('1');
  // categoria e ano
  await page.getByRole('combobox', { name: 'Categoria de despesa' }).selectOption('manutencao_corretiva');
  await expect(kpi('Custo total da frota')).toContainText('R$ 0,00');
  await page.getByRole('combobox', { name: 'Ver por' }).selectOption('ano');
  await expect(page.getByText(`Ano de ${hoje.slice(0, 4)}`)).toBeVisible();
});

test('controle de despesas: por placa, categoria, mês, ano e lançamentos, com Excel de verdade', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('navigation', { name: 'Módulos' }).getByRole('link', { name: 'Controle de despesas' }).click();
  await expect(page.getByRole('heading', { name: 'Controle de despesas' })).toBeVisible();
  await escolher(page, 'Placa', placa);
  const linha = page.getByRole('row', { name: new RegExp(`^${placa}`) });
  await expect(linha).toContainText('R$ 1.200,00');
  await expect(linha).toContainText('R$ 2,40');
  await expect(page.getByText('Manutenção: orçado').locator('..')).toContainText('R$ 0,00');
  const x = await baixar(page, 'Excel');
  expect(x.nome).toMatch(/\.xlsx$/);
  expect(x.bytes.subarray(0, 2).toString()).toBe('PK'); // arquivo .xlsx (zip)
  for (const aba of ['Por categoria', 'Por mês', 'Por ano']) {
    await page.getByRole('tab', { name: aba }).click();
    await expect(page.getByRole('row', { name: /^Total/ })).toContainText('R$ 1.200,00');
  }
  await page.getByRole('tab', { name: 'Lançamentos' }).click();
  await expect(page.getByText('2 lançamento(s)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abastecimento' }).first()).toBeVisible();
});

test('relatórios: 21 disponíveis, mensal consolidado com Excel e PDF; manutenção não vê custos', async ({ page, browser }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('navigation', { name: 'Módulos' }).getByRole('link', { name: 'Relatórios', exact: true }).click();
  const lista = page.getByRole('navigation', { name: 'Lista de relatórios' });
  await expect(lista.getByRole('button')).toHaveCount(21);
  await lista.getByRole('button', { name: 'Relatório mensal consolidado da frota' }).click();
  await escolher(page, 'Placa', placa);
  await page.getByRole('button', { name: 'Gerar relatório' }).click();
  const previa = page.getByRole('article', { name: /Prévia: Relatório mensal consolidado/ });
  await expect(previa.getByAltText('Mascote Nuzda')).toBeVisible();
  await expect(previa).toContainText('Emitido em');
  await expect(previa).toContainText(`Placa ${placa}`);
  await expect(previa.getByText('Custo por km', { exact: true }).first().locator('..')).toContainText('R$ 2,40');
  const pdf = await baixar(page, 'PDF');
  expect(pdf.nome).toMatch(/\.pdf$/);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const xlsx = await baixar(page, 'Excel');
  expect(xlsx.bytes.subarray(0, 2).toString()).toBe('PK');

  await lista.getByRole('button', { name: 'Manutenções pendentes' }).click();
  await page.getByRole('button', { name: 'Gerar relatório' }).click();
  await expect(page.getByRole('article')).toContainText('Freio fazendo barulho');

  // perfil manutenção: só relatórios operacionais
  const ctx = await browser.newContext();
  const m = await ctx.newPage();
  await entrar(m, MANUT.email, MANUT.senha);
  await m.goto('/relatorios');
  const listaM = m.getByRole('navigation', { name: 'Lista de relatórios' });
  await expect(listaM.getByRole('button', { name: 'Histórico de manutenção' })).toBeVisible();
  await expect(listaM.getByRole('button', { name: 'Despesas por veículo' })).toHaveCount(0);
  await expect(listaM.getByRole('button', { name: 'Seguros vigentes' })).toHaveCount(0);
  await m.goto('/despesas');
  await expect(m.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
  await ctx.close();
});

test('central de alertas: filtros por categoria, prioridade, placa e situação', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/alertas');
  await page.getByRole('textbox', { name: 'Placa ou nome' }).fill(placa);
  await expect(page.getByRole('row', { name: /Manutenção pendente/ })).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Prioridade' }).selectOption('amarelo');
  await expect(page.getByRole('row', { name: /Manutenção pendente/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Prioridade' }).selectOption('vermelho');
  await escolher(page, 'Categoria', 'Manutenção (');
  const linha = page.getByRole('row', { name: /Manutenção pendente/ });
  await expect(linha).toHaveCount(1);
  await linha.getByRole('button', { name: 'Marcar como lido' }).click();
  await page.getByRole('combobox', { name: 'Situação' }).selectOption('nao_lidos');
  await expect(page.getByRole('row', { name: /Manutenção pendente/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Situação' }).selectOption('lidos');
  await expect(page.getByRole('row', { name: /Manutenção pendente/ })).toHaveCount(1);
});

test('os 21 relatórios são gerados sem erro e exportam em PDF', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/relatorios');
  const lista = page.getByRole('navigation', { name: 'Lista de relatórios' });
  await expect(lista.getByRole('button')).toHaveCount(21);
  const nomes = await lista.getByRole('button').allInnerTexts();
  expect(nomes).toHaveLength(21);
  for (const nome of nomes) {
    await lista.getByRole('button', { name: nome, exact: true }).click();
    await page.getByRole('button', { name: 'Gerar relatório' }).click();
    await expect(page.getByRole('article', { name: `Prévia: ${nome}` }), nome).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('alert'), nome).toHaveCount(0);
    const pdf = await baixar(page, 'PDF');
    expect(pdf.bytes.subarray(0, 5).toString(), nome).toBe('%PDF-');
  }
});
