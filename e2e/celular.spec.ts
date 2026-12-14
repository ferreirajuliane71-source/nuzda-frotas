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
