# NUZDA FROTAS — regras para quem mexe no código

- Sistema **totalmente independente** do "Nuzda Gestão". Nunca acessar, ler, alterar ou reutilizar repositório, banco, tabelas, credenciais ou arquivos dele. Só a identidade visual é comum (azul #226CCA, branco, mascote porquinho Nuzda).
- Idioma: código, telas, mensagens e commits em português do Brasil. R$, DD/MM/AAAA, km, litros, vírgula decimal.
- Regras de negócio e permissões ficam no Postgres (RLS, gatilhos, funções `security definer` com `set search_path = ''`). A tela só repete a validação para dar mensagem amigável. Esconder menu não é permissão.
- Nunca editar migração já aplicada: criar nova em `supabase/migrations/`. Nunca recriar o banco de produção. Nunca apagar dados históricos (inativar em vez de excluir).
- Toda tabela de negócio: coluna `versao` + gatilho `app.controle_versao`, gatilho `app.auditar`, RLS ligada e `revoke all ... from anon, authenticated` seguido de permissões explícitas.
- Não usar localStorage como banco. Não contratar serviço pago (IA, OCR, GPS, telemetria, mensagens) nem gerar despesa sem autorização expressa da proprietária.
- Nunca commitar `.env*`, chaves `service_role`, senha do banco, `BACKUP_SENHA` ou arquivos de backup.
- Não afirmar que testes passaram sem executá-los. Antes de entregar: `npm run typecheck && npm run lint && npm test && npm run test:db` e, com o ambiente local no ar, `npx playwright test`.
- Cada fase termina com relatório: funcionalidades, arquivos, banco, testes e resultados, pendências, armazenamento, próximas etapas, reversão.
