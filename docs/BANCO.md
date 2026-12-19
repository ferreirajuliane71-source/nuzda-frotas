# Banco de dados (Fases 1 a 4)

Projeto Supabase exclusivo do NUZDA FROTAS. Toda tabela tem RLS; `anon` não acessa nada.

## Perfis (`perfil_usuario`)
| Perfil | Pode |
|---|---|
| administradora | tudo, inclusive usuários, parâmetros e auditoria |
| gestor | veículos, metas, motoristas, alertas |
| manutencao | consultar veículos e metas; manutenções (com anexos), troca de óleo, pneus, checklists e pendências (sem abastecimentos, comprovantes, outras despesas nem despesas consolidadas) |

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

## Fase 2 — Controle de despesas
- `leituras_km` (+ visão `vw_leituras_km` com alertas) — todas as leituras de hodômetro de todos os módulos.
  Cada lançamento gera/atualiza sua leitura (`app.sincronizar_leitura`); o km atual do veículo só sobe.
  Leituras manuais: administrativa, início e fim do mês. `km_percorrido(veiculo, inicio, fim)` devolve a
  distância e quantas leituras inconsistentes há (km nulo se não houver duas leituras).
- `abastecimentos` — origem `painel` ou `link_motorista` (`codigo_envio` impede duplicar o mesmo envio).
- `vw_consumo_intervalos` — consumo de tanque cheio a tanque cheio, com meta vigente, litros excedentes,
  custo excedente/economia e sinaleiro (cinza, verde, amarelo, vermelho).
- `divergencias_combustivel` — geradas por `app.analisar_combustivel` (consumo acima, incompatível, acima da
  capacidade, km menor, intervalo curto, duplicidade, preço fora do padrão, total incompatível, queda de
  eficiência). Status de análise; justificar/encerrar exige observação. Pode abrir manutenção vinculada.
- `link_motorista` — código secreto do link fixo (trocável). `link_motorista_dados` e
  `link_registrar_abastecimento` são as únicas funções liberadas para `anon`; devolvem só nomes e placas.
- `manutencoes` — preventiva/corretiva, origem, prioridade e status; concluir exige data, serviços e valor.
- `trocas_oleo` (+ `vw_oleo_situacao`) — total e próxima troca calculados pelo banco (km e/ou meses).
- `servicos_pneus`, `outras_despesas`.
- `vw_despesas` — todas as despesas uma única vez (manutenção vinculada a óleo/pneus entra só com a diferença).
- `vw_manutencoes_alertas` — programadas próximas ou vencidas.
- Lançamentos não são excluídos: correção e cancelamento exigem motivo (`app.exigir_motivo`), que vai para a auditoria.

## Fase 3 — Checklist, fotos e anexos
Arquivos ficam no **Supabase Storage**, em buckets **privados** (ninguém abre sem login; o painel usa links
temporários de 1 hora). Quem usa o link do motorista nunca grava direto no Storage: a função de servidor
`link-foto` confere o código do link (`link_conferir_foto`, só a chave de serviço chama) e grava a foto.
| Bucket | Conteúdo | Quem vê |
|---|---|---|
| `comprovantes` | foto do cupom do abastecimento (`link/<envio>.jpg` pelo motorista; `painel/<uuid>.<ext>` pela gestão) | administradora e gestor |
| `checklists` | até 3 fotos por checklist (`link/<envio>-<n>.jpg`) | administradora, gestor e manutenção |
| `manutencoes` | anexos das manutenções (`m/<uuid>.<ext>`, foto ou PDF até 5 MB) | administradora, gestor e manutenção |

- `abastecimentos.comprovante` — caminho da foto. **Pelo link é obrigatória** (`link_registrar_abastecimento`
  recusa sem a foto do próprio envio); no painel é opcional. A foto enviada pelo motorista não pode ser removida.
- `checklist_itens` — os 13 itens padrão (5 críticos, 2 só para baú refrigerado); editáveis pela gestão.
- `checklists` + `checklist_respostas` — enviados só por `link_registrar_checklist` (atômico: respostas, km,
  pendências). Data do servidor (Brasília). Conteúdo imutável; a gestão só cancela, com motivo.
- `pendencias` — uma aberta por placa + item. Cada "Não conforme" soma uma ocorrência; item crítico vira
  prioridade crítica. Só usuário autorizado encerra (com descrição); reabrir exige motivo.
  `manutencao_da_pendencia` abre a manutenção (origem checklist) já vinculada.
- `checklist_dispensas` — dispensa da semana com justificativa (cancelamento com motivo).
- `checklist_semana(semana)` — controle semanal (segunda a domingo) com sinaleiro verde/amarelo/vermelho/cinza/
  dispensado. Começa na semana do primeiro checklist enviado.
- `manutencao_anexos` — orçamentos, notas fiscais e fotos; remover = inativar com motivo.

## Fase 4 — Seguros
Só **administradora e gestor** veem ou alteram (RLS). Manutenção e o link do motorista não veem nada (nem franquias).
| Tabela / view | Conteúdo |
|---|---|
| `apolices` | número, tipo (veicular, carga ou outro), seguradora, corretora e contato, vigência, prêmio total, forma de pagamento, parcelas, valor segurado, status (vigente, renovada ou cancelada), apólice anterior |
| `apolice_parcelas` | geradas ao cadastrar (iguais; a última acerta os centavos, mensais a partir do 1º vencimento). Pagamento = data + valor pago |
| `apolice_veiculos` | veículos da apólice com valor segurado, código FIPE, % sobre a FIPE e km de guincho. Remover = inativar com motivo |
| `apolice_coberturas` | 14 coberturas padrão por veículo (casco = franquia principal) + "outra". Situação **contratada / não contratada / não informada** (começa não informada: nada é presumido). Limite e franquia só para contratada |
| `apolice_arquivos` | PDFs da apólice no bucket privado `seguros` (`a/<uuid>.pdf`, até 10 MB). Toda versão entra "em conferência" e só depois vira "conferida" (ou "descartada" com motivo) |
| `propostas_seguro` + `proposta_coberturas` | propostas de renovação (PDF opcional em `p/<uuid>.pdf`). Ao criar, recebem os veículos e coberturas da apólice como "não informada"; `contemplado = false` marca veículo fora da proposta |
| `vw_apolices_situacao` | sinaleiro calculado na hora: verde (> 30 dias), amarelo (até 30), laranja (até 15), vermelho (vence hoje ou vencida), cinza (PDF aguardando conferência). Prazos em `seguro_alerta_amarelo_dias` e `seguro_alerta_laranja_dias` |
| `vw_veiculos_seguro` | apólice veicular vigente de cada veículo ativo (ou "sem seguro"), com franquia de casco |
| `vw_franquias_medias` | média, menor e maior franquia **por cobertura** (casco só com casco, vidros só com vidros) nas apólices vigentes |

- `renovar_apolice(...)` cria a apólice nova com os veículos e coberturas da proposta escolhida (ou da atual),
  marca a anterior como **renovada** e a proposta como aceita (as demais em análise viram recusadas).
  Apólice renovada ou cancelada fica congelada: veículos, coberturas e PDFs não mudam (só parcelas recebem pagamento).
- `vw_despesas` passa a ter `seguro_parcela`: entra **só a parcela paga** (data e valor do pagamento), sem placa
  (a apólice cobre a frota; não há rateio inventado). O prêmio total nunca é somado.

## Ajustes de 17/12/2026 (0.4.1)
- `andamento(checklists)` (campo calculado, `select=*,andamento`) e coluna `andamento` em `checklist_semana`:
  `em_analise` / `programado` / `realizado`, derivados das pendências ligadas às respostas do checklist. Nada é gravado.
- `alertas_lidos` (usuario_id, chave, assinatura, lido_em): marca de lido de cada pessoa no sino. RLS: cada um só vê,
  grava e apaga as próprias marcas. É preferência de leitura, não dado de negócio (desmarcar apaga a marca).

## Fase 5 — Gestão gerencial (0.5.0)
- `painel_gerencial(p_de, p_ate, p_veiculo_id)` (security invoker, só leitura, só administradora/gestor; até 3 anos):
  devolve em um JSON as despesas por mês/placa/categoria (de `vw_despesas`, já sem dupla contagem), km por mês
  (leituras válidas), consumo por intervalos tanque cheio, abastecimentos, manutenções (orçado, realizado, em aberto)
  e seguros (prêmio contratado, pago, a pagar; nulo quando filtrado por placa). Evita o limite de 1000 linhas da API.
- Relatórios são gerados no navegador na hora; nenhuma cópia é guardada no banco ou no Storage.

## Correção 0.5.1
- `service_role` recebeu `select, insert, update` em `public.usuarios` (a função `admin-usuarios` usa a chave de serviço).
  Em produção o `service_role` **não** ganha permissão automática nas tabelas: toda função de servidor que ler tabela
  precisa de `grant` explícito.

## Fase 6 — Homologação (0.6.0)
- `app.dados_demo (tabela, registro_id)`: veículos, motoristas e apólices criados pela demonstração.
- `carregar_dados_demo()` (só administradora; recusa se já carregado ou se placa/apólice da demonstração já existir).
- `remover_dados_demo('REMOVER DEMONSTRAÇÃO')` (só administradora): apaga as apólices de demonstração e tudo o que
  estiver ligado aos veículos de demonstração (lançamentos feitos durante os testes também). Registros reais que só
  apontavam para um motorista de demonstração ficam com o motorista vazio. Gera registros na auditoria.
- `dados_demo_situacao()` (qualquer usuário logado): mostra se há demonstração carregada, para o aviso na tela.
- Arquivos enviados ao Storage durante os testes em registros de demonstração não são apagados por SQL; ficam órfãos
  e podem ser apagados pelo painel do Supabase na implantação.

## Funções (RPC)
`alterar_status_veiculo`, `ajustar_km_veiculo`, `corrigir_placa_veiculo`, `alterar_ativo_motorista`,
`definir_meta_consumo`, `uso_armazenamento`, `backup_devido` (só para a rotina de backup),
`km_percorrido`, `analisar_divergencia`, `manutencao_da_divergencia`, `trocar_link_motorista`,
`link_motorista_dados`, `link_registrar_abastecimento`, `link_registrar_checklist`, `checklist_semana`,
`manutencao_da_pendencia`, `link_conferir_foto` (só chave de serviço), `renovar_apolice`, `painel_gerencial`, `carregar_dados_demo`, `remover_dados_demo`, `dados_demo_situacao`.

## Regras gerais
- Nada é excluído: registros são inativados.
- Coluna `versao` impede que duas pessoas sobrescrevam a mesma ficha sem perceber.
- Migrações: `supabase/migrations/`, nunca editar uma já aplicada.
