import { expect, type Page } from '@playwright/test';

export const ADMIN = { email: 'admin.teste@nuzdafrotas.local', senha: 'SenhaAdmin#2026', nome: 'Administradora Teste' };

const URL_API = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICO = process.env.E2E_SERVICE_ROLE_KEY ?? '';

/** Garante a primeira usuária (vira administradora automaticamente) */
export async function garantirAdmin() {
  const r = await fetch(`${URL_API}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICO, Authorization: `Bearer ${SERVICO}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN.email, password: ADMIN.senha, email_confirm: true, user_metadata: { nome: ADMIN.nome } }),
  });
  if (!r.ok && r.status !== 422) throw new Error(`Falha ao criar admin: ${r.status} ${await r.text()}`);
}

export async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

/** Sufixo único para não colidir entre execuções */
export function sufixo() {
  return Date.now().toString(36).slice(-4).toUpperCase();
}

/** Placa Mercosul aleatória válida (ex.: TST1A23) */
export function placaAleatoria() {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const l = () => L[Math.floor(Math.random() * L.length)];
  const d = () => Math.floor(Math.random() * 10);
  return `${l()}${l()}${l()}${d()}${l()}${d()}${d()}`;
}
