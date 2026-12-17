# Publicação

Nada vai para produção sem passar pela verificação automática (CI) no GitHub.

## Fluxo
1. Alteração em um ramo → pull request → CI (`ci.yml`): tipos, lint, testes unitários, build,
   testes do banco e testes no navegador com Supabase local.
2. Aprovado e mesclado em `main`:
   - **Tela**: o Cloudflare (Workers Builds, conectado ao repositório) executa `npm run build` e
     `npx wrangler deploy`.
   - **Banco**: `publicar-banco.yml` roda quando muda algo em `supabase/`. Ele exige aprovação no
     ambiente `producao`, faz um backup antes, aplica só as migrações novas (`supabase db push`),
     publica as funções `admin-usuarios` e `link-foto` e confere as configurações de login.

## Configuração única no GitHub (Settings → Secrets and variables → Actions)
| Nome | Tipo | Conteúdo |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | segredo | token pessoal do Supabase (Account → Access Tokens) |
| `SUPABASE_DB_PASSWORD` | segredo | senha do banco do projeto NUZDA FROTAS |
| `BACKUP_SENHA` | segredo | senha longa para criptografar backups (guardar cópia fora do computador) |
| `RCLONE_CONF` | segredo (opcional) | configuração do rclone com acesso ao Google Drive |
| `SUPABASE_PROJECT_REF` | variável | identificador do projeto (ex.: `abcd1234...`) |
| `SITE_URL` | variável | endereço público da tela (ex.: `https://nuzda-frotas.<conta>.workers.dev`) |

Criar também o ambiente `producao` (Settings → Environments) com a proprietária como aprovadora.

## Cloudflare
Workers & Pages → Create → Import a repository → `nuzda-frotas`.
Build: `npm run build` · Deploy: `npx wrangler deploy` · Variáveis de build:
`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública "anon"/"publishable", nunca a service_role).

## Primeiro acesso
No Supabase → Authentication → Users → Add user (com e-mail confirmado). O **primeiro** usuário criado
vira administradora automaticamente (mesmo se for criado antes da publicação do banco). Os demais são criados pela própria tela (Configurações → Usuários).

## Reversão
- Tela: Cloudflare → Deployments → escolher a versão anterior → Rollback.
- Código: `git revert` do commit e novo merge.
- Banco: nunca apagar migração aplicada; criar migração nova que desfaz. Em último caso, restaurar
  o backup feito automaticamente antes da publicação (ver RECUPERACAO.md).
