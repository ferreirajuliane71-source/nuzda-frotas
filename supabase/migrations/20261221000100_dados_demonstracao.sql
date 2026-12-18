-- Fase 6 — Homologação: dados de demonstração (seção 28 do escopo)
-- Poucos registros fictícios, claramente identificados ("DEMONSTRAÇÃO", placas DEM…, apólices DEMO-…),
-- carregados e removidos só pela administradora, por botão em Configurações. Nada é carregado sozinho.

-- Registro do que foi criado pela demonstração (só as "raízes": veículos, motoristas e apólices).
create table app.dados_demo (
  tabela      text not null check (tabela in ('veiculos', 'motoristas', 'apolices')),
  registro_id uuid not null,
  criado_em   timestamptz not null default now(),
  criado_por  uuid default auth.uid(),
  primary key (tabela, registro_id)
);
revoke all on app.dados_demo from public, anon, authenticated;

-- Situação: existe demonstração carregada? (qualquer usuário logado pode saber, para ver o aviso na tela)
create function public.dados_demo_situacao()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'carregados', exists (select 1 from app.dados_demo),
    'carregado_em', (select min(criado_em) from app.dados_demo),
    'veiculos', (select count(*) from app.dados_demo where tabela = 'veiculos'),
    'motoristas', (select count(*) from app.dados_demo where tabela = 'motoristas'),
    'apolices', (select count(*) from app.dados_demo where tabela = 'apolices'))
  where auth.uid() is not null;
$$;

create function public.carregar_dados_demo()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  h   date := (now() at time zone 'America/Sao_Paulo')::date;
  v1  uuid; v2 uuid; v3 uuid;
  m1  uuid; m2 uuid; m3 uuid;
  a1  uuid; a2 uuid;
  av  uuid;
  ck  uuid;
  pd  uuid;
  i   record;
  nc  uuid;
  marca constant text := 'DADO DE DEMONSTRAÇÃO — será removido antes da implantação.';
begin
  if not app.tem_perfil('administradora') then
    raise exception 'Só a administradora pode carregar os dados de demonstração.' using errcode = '42501';
  end if;
  if exists (select 1 from app.dados_demo) then
    raise exception 'Os dados de demonstração já estão carregados.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.veiculos where placa in ('DEM1A01', 'DEM2B02', 'DEM3C03'))
     or exists (select 1 from public.apolices where numero in ('DEMO-0001', 'DEMO-0002')) then
    raise exception 'Já existe veículo ou apólice com a identificação da demonstração. Nada foi criado.' using errcode = 'P0001';
  end if;
  perform set_config('app.justificativa', 'Carga dos dados de demonstração (homologação)', true);

  -- Veículos (km começa em zero; as leituras dos lançamentos atualizam a quilometragem)
  insert into public.veiculos (placa, marca, modelo, ano_fabricacao, ano_modelo, tipo_veiculo, combustivel,
                               capacidade_tanque_l, tipo_carroceria, bau_refrigerado, sujeito_checklist, observacoes)
  values ('DEM1A01', 'Volvo', 'FH 540 (demonstração)', 2021, 2022, 'Caminhão', 'diesel_s10', 600, 'Baú frigorífico', true, true, marca)
  returning id into v1;
  insert into public.veiculos (placa, marca, modelo, ano_fabricacao, ano_modelo, tipo_veiculo, combustivel,
                               capacidade_tanque_l, tipo_carroceria, bau_refrigerado, sujeito_checklist, observacoes)
  values ('DEM2B02', 'Mercedes-Benz', 'Atego 2430 (demonstração)', 2019, 2019, 'Caminhão', 'diesel_s10', 300, 'Baú seco', false, true, marca)
  returning id into v2;
  insert into public.veiculos (placa, marca, modelo, ano_fabricacao, ano_modelo, tipo_veiculo, combustivel,
                               capacidade_tanque_l, tipo_carroceria, bau_refrigerado, sujeito_checklist, observacoes)
  values ('DEM3C03', 'Volkswagen', 'Delivery 11.180 (demonstração)', 2020, 2021, 'Caminhão', 'diesel_s10', 150, 'Baú seco', false, true, marca)
  returning id into v3;
  insert into app.dados_demo (tabela, registro_id) values ('veiculos', v1), ('veiculos', v2), ('veiculos', v3);

  insert into public.veiculo_metas_consumo (veiculo_id, media_esperada_kml, observacoes)
  values (v1, 2.8, marca), (v2, 3.5, marca), (v3, 5.0, marca);

  -- Motoristas
  insert into public.motoristas (nome_completo, cnh_categoria, cnh_validade, veiculo_habitual_id, observacoes)
  values ('Motorista Demonstração 1', 'E', h + 400, v1, marca) returning id into m1;
  insert into public.motoristas (nome_completo, cnh_categoria, cnh_validade, veiculo_habitual_id, observacoes)
  values ('Motorista Demonstração 2', 'E', h + 25, v2, marca) returning id into m2;
  insert into public.motoristas (nome_completo, cnh_categoria, cnh_validade, veiculo_habitual_id, observacoes)
  values ('Motorista Demonstração 3', 'D', h + 700, v3, marca) returning id into m3;
  insert into app.dados_demo (tabela, registro_id) values ('motoristas', m1), ('motoristas', m2), ('motoristas', m3);

  -- Abastecimentos (tanque cheio a tanque cheio, para o consumo aparecer)
  insert into public.abastecimentos (veiculo_id, motorista_id, data, km, combustivel, litros, valor_litro, valor_total, posto, tanque_cheio, observacoes)
  values
    (v1, m1, h - 40, 120000, 'diesel_s10', 300, 6.09, 1827.00, 'Posto Demonstração', true, marca),
    (v1, m1, h - 25, 120900, 'diesel_s10', 320, 6.15, 1968.00, 'Posto Demonstração', true, marca),
    (v1, m1, h - 10, 121800, 'diesel_s10', 335, 6.19, 2073.65, 'Posto Demonstração', true, marca),
    (v2, m2, h - 35, 80000, 'diesel_s10', 150, 6.09, 913.50, 'Posto Demonstração', true, marca),
    (v2, m2, h - 15, 80600, 'diesel_s10', 170, 6.15, 1045.50, 'Posto Demonstração', true, marca),
    (v3, m3, h - 30, 40000, 'diesel_s10', 80, 6.09, 487.20, 'Posto Demonstração', true, marca),
    (v3, m3, h - 8, 40450, 'diesel_s10', 90, 6.19, 557.10, 'Posto Demonstração', true, marca);

  -- Duas trocas de óleo
  insert into public.trocas_oleo (veiculo_id, data, km, tipo_oleo, quantidade_l, filtro_oleo, fornecedor,
                                  valor_oleo, valor_filtros, valor_mao_obra, valor_total, intervalo_km, observacoes)
  values
    (v1, h - 38, 120100, '15W40 (demonstração)', 38, true, 'Oficina Demonstração', 1140.00, 260.00, 150.00, 1550.00, 20000, marca),
    (v2, h - 20, 80300, '15W40 (demonstração)', 18, true, 'Oficina Demonstração', 540.00, 180.00, 120.00, 840.00, 15000, marca);

  -- Dois registros de pneus
  insert into public.servicos_pneus (veiculo_id, data, km, tipo_servico, marca, modelo, medida, quantidade, posicao,
                                     fornecedor, valor_unitario, valor_total, observacoes)
  values
    (v1, h - 30, 120500, 'compra', 'Marca Demonstração', 'Modelo D', '295/80R22.5', 2, 'Dianteiros', 'Pneus Demonstração', 1850.00, 3700.00, marca),
    (v2, h - 12, 80650, 'alinhamento', null, null, null, 1, 'Eixo dianteiro', 'Pneus Demonstração', 180.00, 180.00, marca);

  -- Manutenção preventiva (concluída) e corretiva (pendente)
  insert into public.manutencoes (veiculo_id, motorista_id, data_identificacao, km, tipo, categoria, descricao_problema,
                                  servico_necessario, fornecedor, valor_orcado, valor_pecas, valor_mao_obra, valor_total_realizado,
                                  data_realizacao, km_realizacao, servicos_realizados, responsavel, origem, prioridade, status, observacoes)
  values (v2, m2, h - 18, 80400, 'preventiva', 'freios', 'Revisão preventiva dos freios (demonstração)',
          'Troca de pastilhas e regulagem', 'Oficina Demonstração', 1300.00, 800.00, 400.00, 1200.00,
          h - 17, 80420, 'Pastilhas trocadas e freios regulados', 'Oficina Demonstração', 'programada', 'media', 'concluida', marca);
  insert into public.manutencoes (veiculo_id, motorista_id, data_identificacao, km, tipo, categoria, descricao_problema,
                                  servico_necessario, fornecedor, valor_orcado, origem, prioridade, status, observacoes)
  values (v1, m1, h - 5, 121900, 'corretiva', 'refrigeracao', 'Aparelho de refrigeração demorando a gelar (demonstração)',
          'Verificar gás e compressor', 'Refrigeração Demonstração', 2500.00, 'motorista', 'alta', 'pendente', marca);

  -- Outra despesa
  insert into public.outras_despesas (veiculo_id, data, categoria, descricao, valor, observacoes)
  values (v3, h - 6, 'lavagem', 'Lavagem completa (demonstração)', 150.00, marca);

  -- Checklist sem irregularidades (DEM2B02)
  insert into public.checklists (veiculo_id, motorista_id, data, km, observacoes, nao_conformes, criticos, codigo_envio)
  values (v2, m2, h - 1, 80700, marca, 0, 0, gen_random_uuid()) returning id into ck;
  for i in select * from public.checklist_itens where ativo and not so_refrigerado order by ordem loop
    insert into public.checklist_respostas (checklist_id, item_id, ordem, grupo, item_descricao, critico, resposta)
    values (ck, i.id, i.ordem, i.grupo, i.descricao, i.critico, 'conforme');
  end loop;

  -- Checklist com uma irregularidade (DEM1A01): o primeiro item não crítico fica "não conforme" e vira pendência
  select id into nc from public.checklist_itens where ativo and not critico order by ordem limit 1;
  insert into public.checklists (veiculo_id, motorista_id, data, km, observacoes, nao_conformes, criticos, codigo_envio)
  values (v1, m1, h, 121950, marca, case when nc is null then 0 else 1 end, 0, gen_random_uuid()) returning id into ck;
  for i in select * from public.checklist_itens where ativo order by ordem loop
    pd := null;
    if i.id = nc then
      insert into public.pendencias (veiculo_id, item_id, item_descricao, critico, prioridade,
                                     primeira_ocorrencia, ultima_ocorrencia, ultima_descricao)
      values (v1, i.id, i.descricao, false, 'media', h, h, 'Problema de exemplo (demonstração)')
      returning id into pd;
    end if;
    insert into public.checklist_respostas (checklist_id, item_id, ordem, grupo, item_descricao, critico, resposta, descricao, pendencia_id)
    values (ck, i.id, i.ordem, i.grupo, i.descricao, i.critico,
            case when i.id = nc then 'nao_conforme' else 'conforme' end,
            case when i.id = nc then 'Problema de exemplo (demonstração)' end, pd);
  end loop;
  -- DEM3C03 fica sem checklist na semana (checklist pendente)

  -- Apólice vigente (DEM1A01 e DEM2B02)
  insert into public.apolices (numero, tipo, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total,
                               forma_pagamento, parcelas, primeiro_vencimento, observacoes)
  values ('DEMO-0001', 'veicular', 'Seguradora Demonstração', 'Corretora Demonstração', h - 120, h + 245, 12000.00,
          'boleto', 4, h - 110, marca)
  returning id into a1;
  for av in
    insert into public.apolice_veiculos (apolice_id, veiculo_id, valor_segurado, guincho_km, observacoes)
    values (a1, v1, 520000.00, 500, marca), (a1, v2, 280000.00, 300, marca)
    returning id
  loop
    update public.apolice_coberturas set situacao = 'contratada', franquia = 8500.00 where apolice_veiculo_id = av and cobertura = 'casco';
    update public.apolice_coberturas set situacao = 'contratada', franquia = 600.00 where apolice_veiculo_id = av and cobertura = 'vidros';
    update public.apolice_coberturas set situacao = 'contratada', limite = 200000.00 where apolice_veiculo_id = av and cobertura = 'danos_materiais';
    update public.apolice_coberturas set situacao = 'nao_contratada' where apolice_veiculo_id = av and cobertura = 'app';
  end loop;
  update public.apolice_parcelas set data_pagamento = vencimento, valor_pago = valor
   where apolice_id = a1 and vencimento <= h;

  -- Apólice próxima do vencimento (DEM3C03) com proposta de renovação
  insert into public.apolices (numero, tipo, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total,
                               forma_pagamento, parcelas, primeiro_vencimento, observacoes)
  values ('DEMO-0002', 'veicular', 'Seguradora Demonstração', 'Corretora Demonstração', h - 345, h + 20, 5400.00,
          'pix', 1, h - 340, marca)
  returning id into a2;
  insert into public.apolice_veiculos (apolice_id, veiculo_id, valor_segurado, guincho_km, observacoes)
  values (a2, v3, 190000.00, 200, marca) returning id into av;
  update public.apolice_coberturas set situacao = 'contratada', franquia = 5200.00 where apolice_veiculo_id = av and cobertura = 'casco';
  update public.apolice_parcelas set data_pagamento = vencimento, valor_pago = valor where apolice_id = a2 and vencimento <= h;
  insert into app.dados_demo (tabela, registro_id) values ('apolices', a1), ('apolices', a2);

  insert into public.propostas_seguro (apolice_id, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total,
                                       forma_pagamento, parcelas, observacoes)
  values (a2, 'Seguradora Exemplo (demonstração)', 'Corretora Demonstração', h + 20, h + 385, 5900.00, 'boleto', 3, marca);
  update public.proposta_coberturas set situacao = 'contratada', franquia = 4800.00
   where proposta_id = (select id from public.propostas_seguro where apolice_id = a2) and cobertura = 'casco';

  return public.dados_demo_situacao();
end
$$;

create function public.remover_dados_demo(p_confirmacao text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  vs uuid[] := array(select registro_id from app.dados_demo where tabela = 'veiculos');
  ms uuid[] := array(select registro_id from app.dados_demo where tabela = 'motoristas');
  ap uuid[] := array(select registro_id from app.dados_demo where tabela = 'apolices');
  n  integer;
begin
  if not app.tem_perfil('administradora') then
    raise exception 'Só a administradora pode remover os dados de demonstração.' using errcode = '42501';
  end if;
  if p_confirmacao is distinct from 'REMOVER DEMONSTRAÇÃO' then
    raise exception 'Digite REMOVER DEMONSTRAÇÃO para confirmar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from app.dados_demo) then
    raise exception 'Não há dados de demonstração carregados.' using errcode = 'P0001';
  end if;
  -- Registro real feito por motorista de demonstração em veículo real: não apagamos dado real
  if exists (select 1 from public.checklists where motorista_id = any (ms) and not (veiculo_id = any (vs))) then
    raise exception 'Há checklist de veículo real enviado por motorista de demonstração. Corrija antes de remover.' using errcode = 'P0001';
  end if;
  perform set_config('app.justificativa', 'Remoção autorizada dos dados de demonstração', true);

  -- Seguros: propostas, coberturas, parcelas, arquivos e vínculos das apólices de demonstração
  -- e vínculos de veículos de demonstração em apólices reais
  delete from public.proposta_coberturas
   where proposta_id in (select id from public.propostas_seguro where apolice_id = any (ap)) or veiculo_id = any (vs);
  update public.propostas_seguro set apolice_gerada_id = null where apolice_gerada_id = any (ap) and not (apolice_id = any (ap));
  delete from public.propostas_seguro where apolice_id = any (ap);
  delete from public.apolice_coberturas
   where apolice_veiculo_id in (select id from public.apolice_veiculos where apolice_id = any (ap) or veiculo_id = any (vs));
  delete from public.apolice_veiculos where apolice_id = any (ap) or veiculo_id = any (vs);
  delete from public.apolice_parcelas where apolice_id = any (ap);
  delete from public.apolice_arquivos where apolice_id = any (ap);
  update public.apolices set apolice_anterior_id = null where apolice_anterior_id = any (ap) and not (id = any (ap));
  update public.apolices set apolice_anterior_id = null where id = any (ap);
  delete from public.apolices where id = any (ap);

  -- Checklists e pendências
  delete from public.checklist_respostas where checklist_id in (select id from public.checklists where veiculo_id = any (vs));
  delete from public.checklists where veiculo_id = any (vs);
  delete from public.pendencias where veiculo_id = any (vs);
  delete from public.checklist_dispensas where veiculo_id = any (vs);

  -- Despesas, manutenções e quilometragem
  delete from public.divergencias_combustivel where veiculo_id = any (vs);
  delete from public.trocas_oleo where veiculo_id = any (vs);
  delete from public.servicos_pneus where veiculo_id = any (vs);
  delete from public.manutencao_anexos where manutencao_id in (select id from public.manutencoes where veiculo_id = any (vs));
  delete from public.manutencoes where veiculo_id = any (vs);
  delete from public.outras_despesas where veiculo_id = any (vs);
  delete from public.abastecimentos where veiculo_id = any (vs);
  delete from public.leituras_km where veiculo_id = any (vs);
  delete from public.veiculo_metas_consumo where veiculo_id = any (vs);

  -- Referências de registros reais a motoristas/veículos de demonstração ficam vazias (o registro real continua)
  update public.abastecimentos set motorista_id = null where motorista_id = any (ms);
  update public.manutencoes set motorista_id = null where motorista_id = any (ms);
  update public.divergencias_combustivel set motorista_id = null where motorista_id = any (ms);
  update public.motoristas set veiculo_habitual_id = null where veiculo_habitual_id = any (vs) and not (id = any (ms));
  update public.veiculos set motorista_habitual_id = null where motorista_habitual_id = any (ms) and not (id = any (vs));

  update public.motoristas set veiculo_habitual_id = null where id = any (ms);
  update public.veiculos set motorista_habitual_id = null where id = any (vs);
  delete from public.motoristas where id = any (ms);
  delete from public.veiculos where id = any (vs);
  get diagnostics n = row_count;

  delete from app.dados_demo where true;
  return jsonb_build_object('removido', true, 'veiculos', n, 'motoristas', cardinality(ms), 'apolices', cardinality(ap));
end
$$;

revoke all on function public.dados_demo_situacao() from public, anon, authenticated;
grant execute on function public.dados_demo_situacao() to authenticated;
revoke all on function public.carregar_dados_demo() from public, anon, authenticated;
grant execute on function public.carregar_dados_demo() to authenticated;
revoke all on function public.remover_dados_demo(text) from public, anon, authenticated;
grant execute on function public.remover_dados_demo(text) to authenticated;
revoke execute on all functions in schema app from public;
