# Manual do usuário — Fases 1 a 6

## Entrar
Acesse o endereço do sistema, informe e-mail e senha. Quem não tiver acesso deve pedir à administradora.

## Menu e visual
Visual escuro (azul-marinho). Os módulos ficam em abas no topo (no celular, botão ☰). Os módulos ainda
não liberados aparecem como "Em breve".
O sino mostra quantos alertas **não lidos** existem (CNH, troca de óleo, manutenções, combustível,
quilometragem, checklist e seguros). Clicando nele abre a lista: o ✓ marca um alerta como lido e
"Marcar todas como lidas" limpa o número. A marca é só sua; o alerta volta como novo se a situação mudar
e só some de vez quando o problema é resolvido. Na Central de alertas dá para desfazer ("Marcar como não lido").

## Visão geral (administradora e gestor)
No topo, escolha **Ver por** (mês, ano ou período), a placa e a categoria de despesa. "Situação da frota agora"
mostra contagens atuais (veículos ativos, em manutenção, checklists, óleo, seguros vencendo etc.). "Custos do
período" mostra custo total, custo por km, consumo médio, combustível, manutenção e mais; quando falta dado
aparece **indisponível** (nunca zero inventado). Gráficos: evolução mensal, despesas por categoria e por veículo,
consumo por caminhão e acima da meta, preventiva x corretiva, abastecimento e comparativo mensal. O perfil
manutenção vê só manutenções, óleo, checklists e pendências.

## Controle de despesas (administradora e gestor)
Custos do período por placa (com total da frota), por categoria, por mês, por ano e a lista de lançamentos com
link para o módulo de origem. Cada despesa conta uma vez só. Manutenção mostra orçado x realizado; seguro mostra
prêmio contratado x parcelas pagas (só as pagas entram no custo). Cada aba tem Excel, PDF e Imprimir.

## Relatórios
Escolha um dos 21 relatórios na lista, ajuste os filtros e toque em **Gerar relatório**. A prévia aparece na tela
e pode ser baixada em **Excel** ou **PDF** (com mascote, data de emissão, período, filtros e totais) ou impressa.
Os relatórios são montados na hora com os dados atuais; nada fica guardado. O perfil manutenção vê só os
relatórios operacionais (óleo, pneus, manutenções, checklists), sem valores.

## Central de alertas
Filtre por categoria, prioridade (urgente/atenção), placa ou nome e situação (lidos/não lidos). "Marcar todos
como lidos" marca os que estão na tela. Marcar como lido não resolve a pendência que gerou o alerta.

## Veículo 360 (administradora e gestor)
Lista das placas ativas (gasto e km do mês e bolinha do checklist da semana), com busca. Ao tocar em uma
placa abre o detalhe: motorista habitual, hodômetro, troca de óleo, gasto, km, consumo comparado à meta
(com aviso quando passa da meta), checklist da semana, linha do tempo do mês, km por dia, abastecimentos
com comprovante e pendências abertas. No celular o detalhe abre logo abaixo da placa. Seguro entra na Fase 4.

## Veículos
- **Novo veículo**: placa, modelo, ano, tanque, baú refrigerado e demais dados. Campos com * são obrigatórios.
- **Ficha do veículo**: metas de consumo (com histórico), ajuste de km (só com justificativa),
  correção de placa, inativar/reativar e histórico de alterações (administradora).
- Se outra pessoa alterou a ficha enquanto você editava, o sistema avisa e não sobrescreve.

## Motoristas
Cadastro com CNH e validade. O selo mostra se a CNH está em dia, vencendo ou vencida. Motoristas
são inativados, nunca excluídos.

## Abastecimentos (administradora e gestor)
- **Lançamentos**: novo abastecimento (total = litros × valor por litro, ajustável ao cupom), filtros por
  período, placa, motorista e posto; corrigir e cancelar exigem motivo. Exporta para Excel e PDF/impressão.
- **Consumo**: média de tanque cheio a tanque cheio comparada à meta do veículo, com sinaleiro.
- **Divergências de Combustível**: alertas para investigação (não são prova de irregularidade). Analise,
  justifique ou abra uma manutenção vinculada.
- **Link do motorista**: copie o link fixo e envie aos motoristas. Se vazar, troque o código.

## Link do motorista (celular, sem login)
O motorista abre o link, toca em **Registrar abastecimento**, escolhe o nome e a placa e informa data
(hoje ou até 7 dias atrás), km do painel, litros, valor por litro, posto e se encheu o tanque. Ele não vê
valores da frota nem histórico. O lançamento aparece no painel com o selo "Enviado pelo motorista".
**A foto do comprovante (cupom) é obrigatória**: o botão "Tirar foto do comprovante" abre a câmera; a foto é
reduzida no próprio celular antes de enviar. No painel, o ícone de recibo na lista de abastecimentos abre a foto.
No lançamento pelo painel o comprovante é opcional (foto ou PDF) e pode ser anexado depois, pela correção.

**Checklist semanal**: no mesmo link, o motorista toca em **Checklist semanal**, escolhe nome e placa, informa
o km e responde cada item (Conforme / Não conforme / Não se aplica). "Não conforme" pede a descrição; item
crítico mostra na hora "comunique o responsável antes de circular". Pode anexar até 3 fotos. A confirmação só
aparece depois que o servidor gravou, e lembra que o envio não autoriza a circulação do veículo.

## Checklists semanais (administradora, gestor e manutenção)
O link do motorista fica na aba "Link do motorista" desta tela (e também em Abastecimentos), só para administradora e gestor.
- **Controle da semana**: cada placa ativa sujeita a checklist com a cor do último checklist da semana
  (verde sem problemas, amarelo não conforme, vermelho item crítico, cinza não enviado). A gestão pode
  dispensar a semana com justificativa. Acima da cor aparece o **andamento**: *Em análise* (alguma pendência do
  checklist aguarda análise), *Programado* (já virou manutenção) ou *Realizado* (sem problemas ou tudo resolvido).
- **Checklists enviados**: filtros por período, placa e situação; "Ver" mostra respostas, fotos e o
  tratamento de cada item. **Exportar PDF com fotos** baixa o checklist em PDF colorido. A gestão
  pode cancelar um checklist com motivo (ele continua no histórico). Também há filtro por andamento.
- **Pendências**: cada "Não conforme" vira pendência da placa; repetições somam na mesma. "Tratar" permite
  mudar status e prioridade, vincular ou **abrir uma manutenção**, e encerrar descrevendo o que foi feito.
  Um checklist sem problema não encerra pendência.
- **Itens do checklist**: a gestão inclui, edita ou inativa itens (os checklists antigos não mudam).
- A Central de alertas mostra pendências aguardando análise e placas sem checklist (semana passada; a semana
  atual a partir de sexta-feira).

## Manutenções, troca de óleo e pneus (administradora, gestor e manutenção)
- **Manutenções**: do problema identificado até a conclusão (data, serviços e valor efetivo obrigatórios
  para concluir). Programadas próximas ou vencidas aparecem nos alertas.
- **Troca de óleo**: aba Situação com sinaleiro por veículo (pelo km atual e pela data) e histórico de trocas.
  O intervalo padrão vem do cadastro do veículo.
- **Pneus**: compras, recapagens, rodízios, consertos e demais serviços.
- Troca de óleo e pneus podem ser vinculados a uma manutenção para o valor não contar duas vezes.

- **Anexos**: o clipe na lista de manutenções abre os anexos (orçamento, nota fiscal, foto ou PDF até 5 MB).
  Remover um anexo pede motivo e fica no histórico.
## Seguros (administradora e gestor)
- **Painel e vencimentos**: apólices vigentes, veículos segurados e sem seguro, próximas do vencimento e vencidas,
  prêmios, valor segurado, média da franquia de casco e a **central de vencimentos** com sinaleiro
  (verde, amarelo até 30 dias, laranja até 15, vermelho no dia ou vencida, cinza com PDF aguardando conferência).
  A antecedência muda em Configurações → Parâmetros. Os alertas aparecem no sino e na Visão geral.
- **Nova apólice**: número, seguradora, corretora, vigência, prêmio, forma de pagamento e parcelas. Na ficha da apólice:
  inclua os veículos (valor segurado, FIPE, guincho) e preencha as coberturas de cada um como contratada,
  não contratada ou não informada, com limite e franquia. A franquia do casco é a principal.
- **Parcelas**: registre cada pagamento. Só o que foi pago entra nas despesas (categoria Seguros).
- **PDF da apólice**: anexe o PDF. O sistema tenta ler o texto (gratuito, no navegador) e mostra o que achou com a
  página. Você marca o que deve atualizar o cadastro; nada muda sozinho. PDF escaneado não tem texto: preencha à mão.
- **Propostas**: “Nova proposta” abre a comparação lado a lado. Use “Copiar da apólice atual” e ajuste só o que muda.
  O resultado mostra coberturas mantidas, ampliadas, reduzidas, excluídas e não confirmadas, e a diferença do prêmio.
  Exporta para Excel e PDF. “Renovar com esta proposta” cria a apólice nova; a anterior fica guardada como renovada.
- Seguro de carga ou outra modalidade fica separado do veicular (escolha o tipo no cadastro).

## Outras despesas (administradora e gestor)
IPVA, licenciamento, pedágio, multas, estacionamento, lavagem e documentação, por veículo.

## Quilometragem
Na ficha do veículo aparecem todas as leituras de hodômetro de todos os módulos, com alerta quando uma
leitura não combina com as vizinhas. Gestão pode lançar leituras administrativas e de início/fim de mês.

## Configurações (administradora)
- **Usuários**: criar, alterar perfil, redefinir senha, bloquear/liberar acesso.
- **Parâmetros**: prazos de alerta, tolerância de consumo, limite de fotos, frequência de backup.
- **Capacidade** (só para o suporte técnico): uso do banco em relação ao limite do plano.
- **Auditoria**: todas as alterações com autor, data e justificativa.
- **Demonstração**: carrega poucos dados fictícios para testar (placas DEM…, motoristas "Motorista Demonstração",
  apólices DEMO-…) e remove tudo depois, digitando REMOVER DEMONSTRAÇÃO. Enquanto houver demonstração, todas as telas
  mostram um aviso amarelo.

## Trocar minha senha (todos)
Clique no seu nome no topo (no celular, menu ☰ → Trocar minha senha). Informe a senha atual e a nova duas vezes
(mínimo 8 caracteres).
