# Backup

Rotina própria do NUZDA FROTAS (pastas, senha e destinos separados do Nuzda Gestão).

- `backup.yml` roda a cada 6 horas e pergunta ao banco `backup_devido()`; a frequência real
  (6, 12 ou 24 h, padrão 24 h) é definida em Configurações → Parâmetros. Também pode ser
  disparado à mão (Actions → Backup do banco → Run workflow, opção "forçar").
- Conteúdo: estrutura (`schema.sql`) + dados de `public` e dos logins (`auth.users`, `auth.identities`)
  + `manifesto.json` com a contagem de linhas de cada tabela.
- Criptografia: GPG AES-256 com `BACKUP_SENHA`. Sem essa senha o arquivo não abre.
- Destinos: artefato do GitHub (30 dias) e, se `RCLONE_CONF` existir, Google Drive em
  `NuzdaFrotas/backups/banco` (90 dias; os mais antigos são apagados).
- Cada execução grava em `execucoes_backup` (sucesso ou falha), visível para administradora e gestor.
- `teste-restauracao.yml`, todo dia 1º: baixa o último backup, restaura num banco descartável
  e compara as contagens com o manifesto.
- Fotos e anexos (fases seguintes) terão backup próprio de arquivos.
