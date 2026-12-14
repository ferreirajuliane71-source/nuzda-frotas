-- Fase 1: usuários, permissões, veículos, motoristas, metas, configurações e auditoria
begin;
\ir _auxiliares.inc

-- ---------- Usuários criados a partir do Auth ----------
select teste.ok((select perfil from public.usuarios where email = 'adm@teste.local') = 'administradora',
                'primeiro login vira administradora');
select teste.ok((select perfil from public.usuarios where email = 'gestor@teste.local') = 'gestor',
                'perfil gestor vem do app_metadata');
select teste.ok((select perfil from public.usuarios where email = 'manut@teste.local') = 'manutencao',
                'perfil manutenção vem do app_metadata');
select teste.ok((select perfil from public.usuarios where email = 'tardio@teste.local') = 'gestor',
                'perfil gravado logo após a criação do login também é reconhecido');
delete from public.usuarios where email = 'tardio@teste.local';
select teste.ok(not exists (select 1 from public.usuarios where email = 'sem@teste.local'),
                'login com perfil inválido fica sem acesso');

-- ---------- Visitante sem login ----------
set local role anon;
select teste.erro('select * from public.veiculos', 'permission denied', 'visitante sem login não lê veículos');
select teste.erro('select * from public.motoristas', 'permission denied', 'visitante sem login não lê motoristas');
reset role;

-- ---------- Gestor: cadastro de veículos ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;

insert into public.veiculos (placa, marca, modelo, tipo_veiculo, combustivel, km_atual, renavam, chassi)
values ('abc-1d23', 'Volvo', 'VM 270', 'Truck', 'diesel_s10', 150000, '123.456.789-01', '9bw zzz377vt004251');
select teste.ok((select placa from public.veiculos) = 'ABC1D23', 'placa padronizada sem traço e em maiúsculas');
select teste.ok((select renavam from public.veiculos) = '12345678901', 'RENAVAM só com números');
select teste.ok((select chassi from public.veiculos) = '9BWZZZ377VT004251', 'chassi padronizado');
select teste.erro($$insert into public.veiculos (placa, marca, modelo, tipo_veiculo, combustivel)
                   values ('ABC 1D23', 'Ford', 'Cargo', 'Toco', 'diesel_s10')$$,
                  'duplicate key', 'placa duplicada é recusada');
select teste.erro($$insert into public.veiculos (placa, marca, modelo, tipo_veiculo, combustivel)
                   values ('AB12345', 'Ford', 'Cargo', 'Toco', 'diesel_s10')$$,
                  'veiculos_placa_check', 'placa em formato inválido é recusada');
select teste.erro($$insert into public.veiculos (placa, marca, modelo, tipo_veiculo, combustivel, km_atual)
                   values ('XYZ9876', 'Ford', 'Cargo', 'Toco', 'diesel_s10', -5)$$,
                  'km_atual', 'quilometragem negativa é recusada');
select teste.erro('delete from public.veiculos', 'permission denied', 'ninguém exclui veículo (só inativa)');

-- quilometragem não diminui sem ajuste autorizado
select teste.erro($$update public.veiculos set km_atual = 1000 where placa = 'ABC1D23'$$,
                  'não pode ser reduzida', 'redução direta de km é bloqueada');
select teste.ok(teste.afetadas($$update public.veiculos set km_atual = 151000 where placa = 'ABC1D23'$$) = 1,
                'aumento de km é aceito');
select teste.ok((select versao from public.veiculos where placa = 'ABC1D23') = 2, 'versão sobe a cada alteração');
select teste.erro($$select public.ajustar_km_veiculo((select id from public.veiculos where placa = 'ABC1D23'), 10, '', 2)$$,
                  'justificativa', 'ajuste de km sem justificativa é recusado');
select teste.ok((select (public.ajustar_km_veiculo((select id from public.veiculos where placa = 'ABC1D23'),
                 10, 'Troca do hodômetro na revisão', 2)).km_atual) = 10,
                'ajuste de km com justificativa é aceito');

-- placa não muda sem correção autorizada
select teste.erro($$update public.veiculos set placa = 'DEF4G56' where placa = 'ABC1D23'$$,
                  'não pode ser alterada', 'alteração direta de placa é bloqueada');

-- inativação exige justificativa; controle de versão
select teste.erro($$update public.veiculos set status = 'inativo' where placa = 'ABC1D23'$$,
                  'exige justificativa', 'inativar por update simples é bloqueado');
select teste.erro($$select public.alterar_status_veiculo((select id from public.veiculos where placa = 'ABC1D23'),
                    'inativo', 'ok', 3)$$,
                  'exige justificativa', 'inativar com justificativa curta é recusado');
select teste.erro($$select public.alterar_status_veiculo((select id from public.veiculos where placa = 'ABC1D23'),
                    'inativo', 'Vendido em dezembro', 1)$$,
                  'alterado por outra pessoa', 'versão desatualizada é recusada (alteração simultânea)');
select teste.ok((select (public.alterar_status_veiculo((select id from public.veiculos where placa = 'ABC1D23'),
                 'inativo', 'Vendido em dezembro', 3)).status) = 'inativo',
                'inativação com justificativa e versão correta');
select teste.ok((select (public.alterar_status_veiculo((select id from public.veiculos where placa = 'ABC1D23'),
                 'disponivel', 'Compra desfeita, voltou à frota', 4)).status) = 'disponivel',
                'reativação com justificativa');

-- metas de consumo com histórico
select public.definir_meta_consumo((select id from public.veiculos where placa = 'ABC1D23'), 3.5, 3.0, 10, 150000, 'Meta inicial');
select public.definir_meta_consumo((select id from public.veiculos where placa = 'ABC1D23'), 3.2, 2.8, 12, 160000, 'Após reforma');
select teste.ok(teste.conta('select 1 from public.veiculo_metas_consumo') = 2, 'meta anterior é preservada');
select teste.ok(teste.conta('select 1 from public.veiculo_metas_consumo where vigente_ate is null') = 1, 'apenas uma meta vigente');
select teste.ok((select media_esperada_kml from public.veiculo_metas_consumo where vigente_ate is null) = 3.2, 'meta vigente é a nova');
select teste.erro($$select public.definir_meta_consumo((select id from public.veiculos where placa = 'ABC1D23'), 3.0, 3.5, 10, null, null)$$,
                  'metas_minima_ck', 'média mínima maior que a esperada é recusada');
select teste.erro('insert into public.veiculo_metas_consumo (veiculo_id, media_esperada_kml) select id, 4 from public.veiculos',
                  'permission denied', 'meta só é gravada pela função (sem insert direto)');

-- motoristas
insert into public.motoristas (nome_completo, telefone, cnh_numero, cnh_categoria, cnh_validade)
values ('  José   da Silva ', '(65) 99999-1234', '123.456.789-01', 'e', current_date + 20);
select teste.ok((select nome_completo from public.motoristas) = 'José da Silva', 'nome do motorista padronizado');
select teste.ok((select telefone from public.motoristas) = '65999991234', 'telefone só com números');
select teste.ok((select cnh_categoria from public.motoristas) = 'E', 'categoria da CNH em maiúscula');
select teste.erro($$insert into public.motoristas (nome_completo) values ('JOSÉ DA SILVA')$$,
                  'duplicate key', 'motorista com o mesmo nome é recusado');
select teste.erro($$update public.motoristas set ativo = false$$, 'exige justificativa', 'inativar motorista exige justificativa');
select teste.ok((select (public.alterar_ativo_motorista((select id from public.motoristas), false, 'Desligado da empresa', 1)).ativo) = false,
                'motorista inativado com justificativa, sem apagar');
select teste.erro('delete from public.motoristas', 'permission denied', 'ninguém exclui motorista');

-- gestor não administra usuários, configurações nem auditoria
select teste.ok(teste.conta('select 1 from public.usuarios') = 1, 'gestor só vê o próprio usuário');
select teste.ok(teste.afetadas($$update public.usuarios set perfil = 'administradora'$$) = 0, 'gestor não altera perfis');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '99' where chave = 'cnh_alerta_dias'$$) = 0,
                'gestor não altera configurações');
select teste.ok(teste.conta('select 1 from public.auditoria') = 0, 'gestor não vê a auditoria');
select teste.erro('select * from public.uso_armazenamento()', 'Sem permissão', 'gestor não vê a capacidade do plano');
reset role;

-- ---------- Manutenção: só consulta ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.veiculos') = 1, 'manutenção vê veículos');
select teste.erro($$insert into public.veiculos (placa, marca, modelo, tipo_veiculo, combustivel)
                   values ('QWE1R23', 'Ford', 'Cargo', 'Toco', 'diesel_s10')$$,
                  'row-level security', 'manutenção não cadastra veículos');
select teste.ok(teste.afetadas($$update public.veiculos set marca = 'X'$$) = 0, 'manutenção não edita veículos');
select teste.ok(teste.conta('select 1 from public.motoristas') = 0, 'manutenção não vê CNH/dados completos de motoristas');
select teste.ok(teste.conta('select 1 from public.motoristas_contato') = 1, 'manutenção vê nome e telefone dos motoristas');
select teste.erro('select * from public.uso_armazenamento()', 'sem permissão', 'manutenção não consulta capacidade');
select teste.erro($$select public.definir_meta_consumo((select id from public.veiculos limit 1), 3, null, 10, null, null)$$,
                  'sem permissão', 'manutenção não altera metas');
reset role;

-- ---------- Login sem perfil ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.veiculos') = 0, 'login sem perfil não vê veículos');
select teste.ok(teste.conta('select 1 from public.motoristas_contato') = 0, 'login sem perfil não vê motoristas');
reset role;

-- ---------- Administradora ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.usuarios') = 3, 'administradora vê todos os usuários');
select teste.erro($$update public.usuarios set ativo = false where email = 'adm@teste.local'$$,
                  'próprio acesso', 'administradora não se desativa');
select teste.ok(teste.afetadas($$update public.usuarios set perfil = 'manutencao' where email = 'gestor@teste.local'$$) = 1,
                'administradora altera perfil');
reset role;
select teste.ok((select perfil from public.usuarios where email = 'gestor@teste.local') = 'manutencao', 'perfil alterado pela administradora');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.erro($$update public.usuarios set email = 'outro@x' where email = 'manut@teste.local'$$,
                  'permission denied', 'e-mail de login não é alterado pela tela');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '45' where chave = 'cnh_alerta_dias'$$) = 1,
                'administradora altera configuração');
select teste.erro($$update public.configuracoes set valor = '"texto"' where chave = 'cnh_alerta_dias'$$,
                  'mesmo tipo', 'configuração não muda de tipo');
select teste.erro($$update public.configuracoes set valor = '-1' where chave = 'cnh_alerta_dias'$$,
                  'negativo', 'configuração numérica não aceita negativo');

-- auditoria
select teste.ok(teste.conta($$select 1 from public.auditoria where tabela = 'veiculos' and justificativa = 'Troca do hodômetro na revisão'
                              and antes ->> 'km_atual' = '151000' and depois ->> 'km_atual' = '10'$$) = 1,
                'auditoria guarda valor anterior, novo valor e justificativa');
select teste.ok(teste.conta($$select 1 from public.auditoria where tabela = 'veiculos' and acao = 'UPDATE'
                              and depois ? 'marca'$$) = 0,
                'auditoria grava só os campos que mudaram');
select teste.ok(teste.conta($$select 1 from public.auditoria where tabela = 'veiculos' and acao = 'UPDATE'
                              and usuario_id = '00000000-0000-0000-0000-00000000000b'$$) >= 1,
                'auditoria registra quem alterou');
select teste.erro('delete from public.auditoria', 'permission denied', 'auditoria não pode ser apagada');
select teste.erro($$insert into public.auditoria (tabela, registro_id, acao) values ('x','1','INSERT')$$,
                  'permission denied', 'auditoria não aceita lançamento manual');
reset role;

-- ---------- Sempre uma administradora ativa ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select teste.erro($$update public.usuarios set ativo = false where email = 'adm@teste.local'$$,
                  'pelo menos uma administradora', 'não é possível ficar sem administradora ativa');

rollback;
