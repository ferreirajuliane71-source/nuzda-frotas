# Banco de dados (Fase 1)

Projeto Supabase exclusivo do NUZDA FROTAS. Toda tabela tem RLS; `anon` não acessa nada.

## Perfis (`perfil_usuario`)
| Perfil | Pode |
|---|---|
| administradora | tudo, inclusive usuários, parâmetros e auditoria |
| gestor | veículos, metas, motoristas, alertas |
| manutencao | consultar veículos e metas (na Fase 3 ganha o módulo de manutenção) |

**Suporte técnico** (`usuarios.suporte_tecnico`): o primeiro usuário cadastrado; só ele vê a capacidade do
plano (`uso_armazenamento`) e os limites `capacidade_*`. Não muda pelas telas.

O perfil é conferido no banco por `app.perfil_atual()` / `app.tem_perfil(...)`. Usuário inativo
perde o acesso (e o login é bloqueado pela função `admin-usuarios`).

## Tabelas
- `usuarios` — vínculo com o login (`auth.users`), nome, perfil, ativo. Sempre há ao menos uma
  administradora ativa; ninguém retira a própria administração.
- `veiculos` — placa (padrão antigo e Mercosul), RENAVAM, chassi, km, tanque, baú/refrigeração,
  motorista habitual, status (`disponivel`, `em_manutencao`, `indisponivel`, `inativo`).
  Km não diminui sem a função de ajuste com justificativa; troca de placa e inativação exigem
  justificativa.
- `veiculo_metas_consumo` — metas de km/l com vigência (histórico preservado; uma vigente por veículo).
- `motoristas` (+ visão `motoristas_contato`) — nome único, CNH, categoria, validade.
- `configuracoes` — parâmetros (alertas, tolerância, fotos, capacidade, frequência de backup).
- `auditoria` — quem, quando, o quê (só campos alterados) e justificativa.
- `execucoes_backup` — histórico das rotinas de backup e teste de restauração.

## Funções (RPC)
`alterar_status_veiculo`, `ajustar_km_veiculo`, `corrigir_placa_veiculo`, `alterar_ativo_motorista`,
`definir_meta_consumo`, `uso_armazenamento`, `backup_devido` (só para a rotina de backup).

## Regras gerais
- Nada é excluído: registros são inativados.
- Coluna `versao` impede que duas pessoas sobrescrevam a mesma ficha sem perceber.
- Migrações: `supabase/migrations/`, nunca editar uma já aplicada.
