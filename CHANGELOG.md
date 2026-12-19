# Histórico de versões

## 0.6.1 — Atalho do link do motorista (19/12/2026)
- O link do motorista (abastecimento e checklist) também aparece em Checklists semanais → aba "Link do motorista"
  (administradora e gestor). Continua em Abastecimentos.

## 0.6.0 — Fase 6: Homologação (17/12/2026)
- **Dados de demonstração** (Configurações → Demonstração, só administradora): 3 caminhões (DEM1A01, DEM2B02, DEM3C03),
  3 motoristas, 7 abastecimentos, 2 trocas de óleo, 2 serviços de pneus, 1 preventiva, 1 corretiva, checklist sem
  e com irregularidade, 1 caminhão com checklist pendente, 2 apólices (vigente e perto do vencimento) e 1 proposta.
  Nada é carregado sozinho. Remoção por botão com a frase REMOVER DEMONSTRAÇÃO, registrada na auditoria.
- Aviso amarelo em todas as telas enquanto houver dados de demonstração.
- **Trocar minha senha**: clicando no nome (no celular, no menu ☰). Confere a senha atual antes.
- Roteiro de homologação para a proprietária: `docs/ROTEIRO-HOMOLOGACAO.md`.

## 0.5.1 — Correção (17/12/2026)
- Criar usuário em Configurações falhava com "Somente a administradora pode gerenciar usuários": a função do servidor
  não tinha permissão na tabela de usuários em produção. Permissão explícita concedida.

## 0.5.0 — Fase 5: Gestão gerencial (17/12/2026)
- Visão geral com filtros (mês, ano ou período; placa; categoria): situação da frota agora (14 contagens) e custos do
  período (custo total, custo por km, consumo médio, gasto diário etc.). Indicador sem dado aparece como "indisponível".
- Gráficos: evolução mensal, despesas por categoria e por veículo, consumo por caminhão, consumo acima da meta,
  preventiva x corretiva, gastos com abastecimento e comparativo mensal.
- Novo módulo **Controle de despesas**: por placa, categoria, mês, ano e lançamentos, com links para a origem.
  Mesma despesa nunca conta duas vezes; manutenção orçada x realizada; seguro: prêmio contratado x parcelas pagas.
- Novo módulo **Relatórios** com 21 relatórios, gerados na hora (nada guardado), em Excel (.xlsx), PDF com mascote
  e Impressão, com data de emissão, período, filtros e totais. Perfil manutenção só vê os operacionais.
- Exportações das listas passaram de CSV para **Excel .xlsx de verdade** + PDF + Imprimir.
- Central de alertas: filtros por categoria, prioridade, placa/nome e lido/não lido; "Marcar todos como lidos";
  novos alertas de manutenção pendente e de armazenamento (só suporte técnico).
- Banco: função `painel_gerencial` (só leitura, sem tabela nova).

## 0.4.1 — Ajustes do checklist e do sino (17/12/2026)
- Checklist: coluna de andamento **Em análise / Programado / Realizado**, calculada das pendências do checklist
  (em análise enquanto alguma aguarda análise; programado quando já virou manutenção; realizado quando não houve
  problema ou tudo foi resolvido). Aparece no controle da semana, nos checklists enviados (com filtro) e no detalhe.
- Checklist: botão **Exportar PDF com fotos** (PDF colorido gerado no navegador, sem serviço pago).
- Sino de notificações: abre a lista dos alertas novos com **Marcar como lida** em cada um e **Marcar todas como lidas**.
  A marca é de cada usuário, fica no banco e o alerta volta como novo se a situação mudar.

## 0.4.0 — Fase 4: Seguros (18/12/2026)
- Apólices com vários veículos, cada um com valor segurado, FIPE, guincho, coberturas e franquias próprias.
- Coberturas como contratada / não contratada / não informada (nada é presumido); seguro de carga e outras modalidades separados.
- Parcelas do prêmio: só as pagas entram nas despesas (sem contar o prêmio duas vezes).
- Vencimentos com sinaleiro (prazos configuráveis), central de vencimentos e alertas no sino e na Visão geral.
- PDF da apólice com leitura gratuita no navegador e tela de conferência antes de atualizar o cadastro.
- Propostas de renovação com comparação lado a lado, exportação Excel/PDF e renovação que preserva a apólice anterior.
- Seguro no Veículo 360 e "Seguros" como fatia própria na composição do gasto.

## 0.3.1 — Novo visual escuro e Veículo 360 (17/12/2026)
- Visual escuro azul-marinho em todas as telas, aprovado pela Juliane a partir do protótipo.
- Topo com mascote, título e módulos em abas (sem menu lateral); no celular, gaveta pelo botão ☰.
- Visão geral nova com indicadores reais do mês, gráfico diário, composição do gasto, rankings e pontos de atenção.
- Novo módulo Veículo 360: lista de placas que abre o detalhe completo do veículo.
- Regras, permissões e banco **sem alteração** (nenhuma migração nova).

## 0.3.0 — Fase 3: Checklist, fotos e anexos (17/12/2026)
- Link do motorista: foto do comprovante do abastecimento **obrigatória** (decisão de 17/12/2026).
- Link do motorista: checklist semanal com 13 itens (baú só para refrigerados), aviso de item crítico e até 3 fotos.
- Pendências por placa + item (repetições somam), manutenção aberta a partir da pendência, encerramento com descrição.
- Controle semanal com sinaleiro e dispensa justificada; alertas de pendências e de checklist não enviado.
- Comprovantes no painel (ver e anexar) e anexos das manutenções (orçamentos, notas, fotos, PDF).
- Arquivos em buckets privados do Supabase Storage, abertos por link temporário.

## 0.2.0 — Fase 2: Controle de despesas (14/12/2026)
- Abastecimentos com consumo de tanque cheio a tanque cheio, sinaleiro e Divergências de Combustível.
- Link fixo do motorista (sem login) para registrar abastecimento pelo celular.
- Manutenções (preventiva/corretiva, fluxo de status), troca de óleo com situação por veículo, pneus e outras despesas.
- Quilometragem centralizada na ficha do veículo, com alertas de inconsistência.
- Central de alertas ampliada e painel com manutenção e despesas do mês.
- Exportação para Excel (CSV) e PDF/impressão.

## 0.1.1 (14/12/2026)
- Visual no padrão do Nuzda Gestão: menu azul com mascote em destaque e seções, topo com trilha e iniciais, painel "Olá, ...".
- Mascote maior no login e no menu.
- Capacidade do plano visível só para o suporte técnico (verificado no banco).
- Primeira administradora reconhecida mesmo com login criado antes do banco.

## 0.1.0 — Fase 1: Fundação (14/12/2026)
- Identidade visual (azul #226CCA, mascote), menu lateral recolhível e versão para celular.
- Login, usuários e perfis (administradora, gestor, manutenção) com permissões no banco.
- Cadastro de veículos (metas de consumo com histórico, km protegido, placa, inativação) e motoristas (CNH).
- Alertas de CNH, parâmetros, painel de capacidade, auditoria completa.
- Testes do banco, unitários e no navegador; CI no GitHub.
- Rotinas de publicação do banco, backup criptografado e teste mensal de restauração.
