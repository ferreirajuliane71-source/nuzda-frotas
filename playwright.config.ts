import { defineConfig, devices } from '@playwright/test';

// Testes de ponta a ponta contra um ambiente local completo (banco + Auth + API + função).
// Local sem Docker: scripts/e2e/subir-ambiente.sh. Na integração contínua: Supabase local (supabase start).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_URL ?? 'http://127.0.0.1:4173',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    ...(process.env.E2E_CHROME_CANAL ? { channel: process.env.E2E_CHROME_CANAL } : {}),
  },
  projects: [
    { name: 'computador', use: { ...devices['Desktop Chrome'] }, testIgnore: /celular/ },
    { name: 'celular', use: { ...devices['Pixel 7'] }, testMatch: /celular/ },
  ],
});
