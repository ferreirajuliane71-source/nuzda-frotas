import { test, expect } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, sufixo } from './apoio';

// Fase 6 — Homologação: dados de demonstração (carregar e remover) e "Trocar minha senha".
test.describe.configure({ mode: 'serial' });

const URL_API = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICO = process.env.E2E_SERVICE_ROLE_KEY ?? '';
const GESTOR = { email: `gestor6.${sufixo().toLowerCase()}@nuzdafrotas.local`, senha: 'SenhaTeste#123', nova: 'NovaSenha#456' };

test.beforeAll(async () => {
  await garantirAdmin();
  const r = await fetch(`${URL_API}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: GESTOR.email, password: GESTOR.senha, email_confirm: true,
      user_metadata: { nome: 'Gestor Fase 6' }, app_metadata: { perfil: 'gestor' } }),
  });
  if (!r.ok) throw new Error(`Falha ao criar gestor: ${r.status} ${await r.text()}`);
});

test('demonstração: carregar, ver o aviso e os dados nas telas, remover com confirmação', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Demonstração', exact: true }).click();
  await expect(page.getByText('Nenhum dado de demonstração carregado.')).toBeVisible();
  await page.getByRole('button', { name: 'Carregar dados de demonstração' }).click();
  const aviso = page.getByRole('status').filter({ hasText: 'Dados de demonstração no sistema' });
  await expect(aviso).toBeVisible();
  await expect(page.getByText(/3 veículos, 3 motoristas e 2 apólices de demonstração/)).toBeVisible();

  await page.goto('/veiculos');
  await expect(page.getByText('DEM1A01').first()).toBeVisible();
  await expect(aviso).toBeVisible();
  await page.goto('/seguros');
  await expect(page.getByText('DEMO-0002').first()).toBeVisible();

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Demonstração', exact: true }).click();
  await page.getByRole('button', { name: 'Remover dados de demonstração' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Remover dados de demonstração' });
  await expect(dialogo.getByRole('button', { name: 'Remover', exact: true })).toBeDisabled();
  await dialogo.getByRole('textbox').fill('REMOVER DEMONSTRAÇÃO');
  await dialogo.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByText('Nenhum dado de demonstração carregado.')).toBeVisible();
  await expect(aviso).toHaveCount(0);
  await page.goto('/veiculos');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('DEM1A01')).toHaveCount(0);
});

test('gestor não vê a aba de demonstração (o banco também recusa: ver teste do banco)', async ({ page }) => {
  await entrar(page, GESTOR.email, GESTOR.senha);
  await page.goto('/configuracoes');
  await expect(page.getByRole('button', { name: 'Demonstração', exact: true })).toHaveCount(0);
});

test('trocar minha senha: confere a senha atual e passa a valer a nova', async ({ page }) => {
  await entrar(page, GESTOR.email, GESTOR.senha);
  await page.getByRole('button', { name: 'Minha conta: trocar minha senha' }).click();
  const d = page.getByRole('dialog', { name: 'Trocar minha senha' });
  await d.getByLabel('Senha atual').fill('errada123');
  await d.getByRole('textbox', { name: 'Nova senha', exact: true }).fill(GESTOR.nova);
  await d.getByLabel('Repita a nova senha').fill(GESTOR.nova);
  await d.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(d.getByText('Senha atual incorreta.')).toBeVisible();
  await d.getByLabel('Senha atual').fill(GESTOR.senha);
  await d.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByLabel('E-mail')).toBeVisible(); // espera a saída terminar antes de entrar de novo
  await entrar(page, GESTOR.email, GESTOR.nova);
});

test('link do motorista também aparece em Checklists semanais, igual ao de Abastecimentos', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/abastecimentos?aba=link');
  const campo = page.getByRole('textbox', { name: 'Endereço do link do motorista' });
  await expect(campo).toHaveValue(/\/m\//);
  const url = await campo.inputValue();
  await page.goto('/checklists');
  await page.getByRole('tab', { name: 'Link do motorista', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Endereço do link do motorista' })).toHaveValue(url);
});
