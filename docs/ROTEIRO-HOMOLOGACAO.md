# Roteiro de homologação — NUZDA FROTAS (Fase 6)

Para a proprietária testar o sistema antes da implantação, no computador e no celular.
Marque cada item como OK ou anote o que estranhou (print ajuda). Nada aqui custa dinheiro.

## Antes de começar (administradora)
1. Configurações → Demonstração → **Carregar dados de demonstração**.
2. Confira o aviso amarelo no topo das telas: ele indica que há dados fictícios no sistema.
3. Crie o usuário da proprietária com perfil **Proprietária / gestor da frota** e entregue a senha por um canal seguro.
4. A proprietária entra e troca a senha: clica no próprio nome (no celular, menu ☰ → Trocar minha senha).

## 1. Visão geral (computador)
- [ ] Os números de "Situação da frota agora" batem com o que existe: 3 caminhões, 1 manutenção pendente, checklists.
- [ ] Mude "Ver por" para Mês, Ano e Período. Os custos mudam conforme o filtro.
- [ ] Escolha a placa DEM1A01: só os custos dela aparecem.
- [ ] Indicador sem dado aparece como "indisponível", nunca como zero.

## 2. Veículos e motoristas
- [ ] Abra DEM1A01: ficha, quilometragem, meta de consumo e histórico.
- [ ] Edite um dado do veículo, salve e recarregue a página: a alteração continua lá.
- [ ] Cadastre um motorista de teste e depois inative-o com justificativa: ele some da lista do link, mas o histórico fica.

## 3. Abastecimento e consumo
- [ ] Lance um abastecimento no painel: o valor total é calculado sozinho.
- [ ] Abra o **link do motorista** no celular (Abastecimentos → Link do motorista): escolha o nome e a placa,
      tire a foto do comprovante e envie. O lançamento aparece no painel como "Link do motorista".
- [ ] Veja o consumo (km/L) de DEM1A01 comparado à meta.

## 4. Manutenção, óleo e pneus
- [ ] Abra a manutenção corretiva de DEM1A01: mude o status para Programada e depois conclua (o sistema exige data,
      serviço e valor).
- [ ] Veja a próxima troca de óleo prevista de DEM1A01 e DEM2B02.
- [ ] Veja os 2 serviços de pneus.

## 5. Checklist (celular)
- [ ] Pelo link do motorista, faça o checklist de DEM3C03 (o caminhão que está pendente na semana).
      Marque um item como "Não conforme", descreva e tire uma foto.
- [ ] No painel (Checklists semanais): DEM3C03 deixa de estar pendente e a pendência aparece.
- [ ] Abra o checklist e use **Exportar PDF com fotos**.

## 6. Seguros
- [ ] DEMO-0002 aparece como perto do vencimento (sinaleiro e sino).
- [ ] Compare a proposta de renovação com a apólice atual (Seguros → apólice → Comparar).
- [ ] Na DEMO-0001, confira que só as parcelas pagas entram nas despesas.

## 7. Controle de despesas e relatórios
- [ ] Controle de despesas: confira os totais por placa, por categoria, por mês e a lista de lançamentos.
- [ ] Relatórios: gere o "Relatório mensal consolidado da frota" e baixe em **Excel** e em **PDF**. Abra os dois.
- [ ] Teste **Imprimir** em um relatório.

## 8. Alertas
- [ ] Sino: marque um alerta como lido. O número diminui, mas a pendência continua aberta.
- [ ] Central de alertas: filtre por categoria, prioridade e placa.

## 9. Permissões
- [ ] Crie um usuário de perfil **Manutenção**: ele não vê valores, custos, seguros nem Configurações.

## Ao terminar
- Anote as correções e melhorias pedidas. Elas entram na própria Fase 6, antes da implantação.
- Na **Fase 7** (implantação), a administradora remove os dados de demonstração: Configurações → Demonstração →
  Remover, digitando REMOVER DEMONSTRAÇÃO. Depois cadastra os caminhões, motoristas e usuários reais.
