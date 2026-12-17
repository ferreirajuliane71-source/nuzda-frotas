# NUZDA FROTAS — Gestão Inteligente de Frota

Sistema web de gestão da frota do Frigorífico Nuzda: veículos, motoristas, checklist, manutenção,
combustível, eficiência, custos e alertas. Funciona no computador e no celular.

> Sistema independente do Nuzda Gestão: banco, código, credenciais e publicação próprios.

## Pilha

| Parte | Tecnologia | Custo |
|---|---|---|
| Tela | React 19 + Vite + TypeScript + Tailwind | — |
| Hospedagem | Cloudflare Workers (arquivos estáticos) | gratuito |
| Banco, login, arquivos | Supabase (projeto exclusivo) | gratuito até o limite; depois Pro |
| Rotinas (testes, publicação do banco, backup) | GitHub Actions | gratuito (repositório privado: 2.000 min/mês) |
| Cópia externa do backup | Google Drive via rclone | gratuito |

## Pastas

- `src/` tela (páginas em `src/paginas`, componentes em `src/componentes`, regras auxiliares em `src/lib`)
- `supabase/migrations/` estrutura do banco (nunca editar migração já aplicada)
- `supabase/tests/` testes do banco (permissões, regras, auditoria)
- `supabase/functions/admin-usuarios/` função que cria usuários, redefine senha e bloqueia acesso
- `supabase/functions/link-foto/` função que recebe as fotos do link do motorista (comprovante e checklist)
- `e2e/` testes no navegador (Playwright), computador e celular
- `scripts/` testes do banco, ambiente local sem Docker, backup e restauração
- `.github/workflows/` CI, publicação do banco, backup e teste de restauração
- `docs/` documentação

## Comandos

```bash
npm ci
npm run dev          # tela em http://127.0.0.1:5173 (precisa de .env.local, ver .env.example)
npm run typecheck && npm run lint && npm test
npm run test:db      # testes do banco (DB_URL=... ou PG_ADMIN_URL=...)
npx playwright test  # testes no navegador (ver docs/INSTALACAO.md)
npm run build
```

## Documentação

- [Instalação e ambiente local](docs/INSTALACAO.md)
- [Publicação](docs/PUBLICACAO.md)
- [Banco de dados](docs/BANCO.md)
- [Backup](docs/BACKUP.md) e [Recuperação](docs/RECUPERACAO.md)
- [Manual do usuário](docs/MANUAL-USUARIO.md)
- [Continuidade (para quem assumir o projeto)](docs/CONTINUIDADE.md)
- [Histórico de versões](CHANGELOG.md)
