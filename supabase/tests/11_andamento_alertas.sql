begin;
\ir _auxiliares.inc

-- Preparação: uma placa, um motorista e dois checklists pelo link
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual, bau_refrigerado)
values ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000, false);
insert into public.motoristas (id, nome_completo) values ('20000000-0000-0000-0000-000000000001', 'João da Silva');
select set_config('teste.codigo', (select codigo from public.link_motorista), true);
create function pg_temp.respostas(p_nc text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('item_id', id,
           'resposta', case when descricao = any (p_nc) then 'nao_conforme' else 'conforme' end,
           'descricao', case when descricao = any (p_nc) then 'Problema visto' end) order by ordem)
    from public.checklist_itens where ativo and not so_refrigerado
$$;
select set_config('teste.ok', pg_temp.respostas('{}')::text, true);
select set_config('teste.nc', pg_temp.respostas(array['Freios e freio de estacionamento', 'Estepe'])::text, true);

set local role anon;
select public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 9100, current_setting('teste.ok')::jsonb, null, null);
reset role;

-- ---------- Andamento ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((select andamento = 'realizado' from public.checklist_semana() where placa = 'ABC1D23'),
                'checklist sem não conforme = Realizado');
reset role;

set local role anon;
select public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000002',
  '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 9200, current_setting('teste.nc')::jsonb, null, null);
select teste.erro($$select public.andamento(c) from public.checklists c$$, 'permission denied', 'quem usa o link não lê o andamento');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((select andamento = 'em_analise' and sinaleiro = 'vermelho' from public.checklist_semana() where placa = 'ABC1D23'),
                'pendências aguardando análise = Em análise (o sinaleiro continua mostrando o resultado)');
select teste.ok((select public.andamento(c) = 'em_analise' from public.checklists c where c.km = 9200),
                'andamento por checklist: Em análise');
select teste.ok((select public.andamento(c) = 'realizado' from public.checklists c where c.km = 9100),
                'o checklist anterior, sem problemas, continua Realizado');
update public.pendencias set status = 'em_analise' where item_descricao = 'Estepe';
select teste.ok((select andamento = 'em_analise' from public.checklist_semana() where placa = 'ABC1D23'), 'pendência em análise = Em análise');
select public.manutencao_da_pendencia(p.id, 'freios', null, null, p.versao) from public.pendencias p where p.critico;
update public.pendencias set status = 'resolvida', resolucao = 'Estepe calibrado na borracharia' where item_descricao = 'Estepe';
select teste.ok((select andamento = 'programado' from public.checklist_semana() where placa = 'ABC1D23'),
                'nenhuma em análise e uma já virou manutenção = Programado');
update public.pendencias set status = 'resolvida', resolucao = 'Freio regulado na oficina' where critico;
select teste.ok((select andamento = 'realizado' from public.checklist_semana() where placa = 'ABC1D23'),
                'todas as pendências resolvidas = Realizado');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select public.andamento(c) from public.checklists c') = 2, 'manutenção vê o andamento dos checklists');
reset role;

-- ---------- Alertas lidos ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
insert into public.alertas_lidos (chave, assinatura) values ('cnh-1', 'CNH vencida|João|Validade 01/12/2026');
select teste.ok((select usuario_id = '00000000-0000-0000-0000-00000000000b' from public.alertas_lidos where chave = 'cnh-1'),
                'marca de lido fica no nome de quem marcou');
select teste.erro($$insert into public.alertas_lidos (usuario_id, chave, assinatura)
                    values ('00000000-0000-0000-0000-00000000000a', 'cnh-2', 'x')$$, 'permission denied', 'não marca lido por outra pessoa');
select teste.ok(teste.afetadas($$update public.alertas_lidos set assinatura = 'nova', lido_em = now() where chave = 'cnh-1'$$) = 1,
                'remarcar como lido atualiza a assinatura');
select teste.ok(teste.afetadas($$insert into public.alertas_lidos (chave, assinatura, lido_em) values ('cnh-1', 'outra', now())
                                  on conflict (usuario_id, chave) do update
                                  set chave = excluded.chave, assinatura = excluded.assinatura, lido_em = excluded.lido_em$$) = 1,
                'upsert (como a tela faz) é permitido');
select teste.ok((select count(*) = 1 and bool_and(assinatura = 'outra') from public.alertas_lidos where chave = 'cnh-1'),
                'upsert regrava a marca sem duplicar');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.alertas_lidos') = 0, 'cada pessoa vê só as próprias marcas');
select teste.ok(teste.afetadas($$delete from public.alertas_lidos where true$$) = 0, 'não apaga marca de outra pessoa');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.afetadas($$delete from public.alertas_lidos where chave = 'cnh-1'$$) = 1, 'marcar como não lido apaga a própria marca');
reset role;

set local role anon;
select teste.erro('select 1 from public.alertas_lidos', 'permission denied', 'sem login não acessa alertas lidos');
reset role;

rollback;
