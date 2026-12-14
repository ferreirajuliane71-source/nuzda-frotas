# Instalação e ambiente local

## Requisitos
Node 22+, npm. Para testes do banco: `psql`. Para o ambiente completo: Supabase CLI + Docker
(ou o ambiente sem Docker descrito abaixo).

## Tela
```bash
npm ci
cp .env.example .env.local   # preencher VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev
```
`.env.local` nunca vai para o GitHub.

## Ambiente completo com Supabase CLI (Docker)
```bash
supabase start
DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:db
supabase functions serve --no-verify-jwt
```

## Ambiente sem Docker (usado no desenvolvimento)
`scripts/e2e/subir-ambiente.sh` sobe Postgres + GoTrue (login) + PostgREST + Deno (função) + um
roteador na porta 54321, com os binários oficiais dos projetos Supabase.
```bash
PG_ADMIN_URL=postgresql://postgres@localhost:55432/postgres BIN=/tmp/bin ./scripts/e2e/subir-ambiente.sh
source /tmp/frotas-e2e/env
npx playwright test          # E2E_CHROME_CANAL=chrome para usar o Chrome instalado
./scripts/e2e/derrubar-ambiente.sh
```

## Testes do banco
`scripts/testar-banco.sh` roda `supabase/tests/*.sql`, cada arquivo dentro de uma transação desfeita
no final (não deixa dados). Use `DB_URL` (banco Supabase local) ou `PG_ADMIN_URL` (Postgres puro:
cria um banco temporário, aplica um "simulador" mínimo do Supabase e as migrações, e apaga no fim).
**Nunca** aponte `DB_URL` para produção.
