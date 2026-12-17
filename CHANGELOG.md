# Histórico de versões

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
