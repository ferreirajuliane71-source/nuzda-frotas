import { test, expect } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin } from './apoio';

test.beforeAll(async () => { await garantirAdmin(); });

test('no celular o menu abre em gaveta e as telas funcionam', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await expect(page.getByRole('link', { name: 'Veículos', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Veículos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Veículos' })).toBeVisible();
  await page.getByRole('button', { name: 'Novo veículo' }).click();
  await expect(page.getByLabel('Placa')).toBeVisible();
  // nada fica cortado na horizontal
  const larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(larguraOk).toBe(true);
});

test('link do motorista cabe na tela do celular', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/abastecimentos?aba=link');
  const url = await page.getByLabel('Endereço do link do motorista').inputValue();
  await page.goto(url);
  await page.getByRole('button', { name: /Registrar abastecimento/ }).click();
  await expect(page.getByRole('button', { name: 'Enviar abastecimento' })).toBeVisible();
  const larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(larguraOk).toBe(true);
});

test('checklist do motorista cabe na tela do celular', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/abastecimentos?aba=link');
  const url = await page.getByLabel('Endereço do link do motorista').inputValue();
  await page.goto(url);
  await page.getByRole('button', { name: /Checklist semanal/ }).click();
  const placa = page.getByRole('combobox', { name: 'Placa' });
  await placa.selectOption({ index: 1 });
  await expect(page.getByRole('button', { name: 'Não conforme' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar checklist' })).toBeVisible();
  const larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(larguraOk).toBe(true);
});

test('no celular o Veículo 360 abre o detalhe logo abaixo da placa', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Veículo 360', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Veículo 360' })).toBeVisible();
  const primeira = page.getByRole('listitem').first();
  await primeira.getByRole('button').click();
  await expect(primeira.getByRole('link', { name: 'Abrir ficha completa' })).toBeVisible();
  await expect(primeira.getByText('Hodômetro')).toBeVisible();
  const larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(larguraOk).toBe(true);
});

test('no celular a tela de Seguros cabe e abre a ficha da apólice', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Seguros', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Seguros' })).toBeVisible();
  await expect(page.getByText('Central de vencimentos')).toBeVisible();
  let larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(larguraOk).toBe(true);
  const apolice = page.getByRole('link', { name: /apólice/ }).first();
  if (await apolice.count()) {
    await apolice.click();
    await expect(page.getByRole('heading', { name: /^Apólice /, level: 1 })).toBeVisible();
    larguraOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(larguraOk).toBe(true);
  }
});
