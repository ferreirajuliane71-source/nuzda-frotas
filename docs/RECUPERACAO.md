# Recuperação

1. Baixar o backup (artefato do GitHub em Actions → execução → Artifacts, ou do Google Drive
   `NuzdaFrotas/backups/banco`).
2. Preparar um banco descartável com a estrutura e sem dados: `supabase db start && supabase db reset --local --no-seed`
   (local) ou um projeto Supabase novo com `supabase db push`. Então restaurar:
   ```bash
   BACKUP_SENHA='...' DB_URL_DESTINO='postgresql://...' ./scripts/backup/restaurar-banco.sh arquivo.tar.gpg
   ```
   O script recusa banco que já tenha dados, carrega os dados e compara as contagens com o manifesto.
   O `schema.sql` do backup serve de referência caso as migrações do repositório não estejam disponíveis.
3. Só depois, com autorização da proprietária, restaurar no projeto definitivo (projeto novo e
   apontar a tela para ele, ou restaurar num projeto zerado). Nunca restaurar por cima de dados.
