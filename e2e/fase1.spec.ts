import { test, expect, type Page } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, placaAleatoria, sufixo } from './apoio';

test.beforeAll(async () => { await garantirAdmin(); });

async function cadastrarVeiculo(page: Page, placa: string) {
  await page.goto('/veiculos/novo');
  await page.getByRole('textbox', { name: 'Placa', exact: true }).fill(placa);
  await page.getByRole('textbox', { name: 'Marca', exact: true }).fill('Volvo');
  await page.getByRole('textbox', { name: 'Modelo', exact: true }).fill('VM 270');
  await page.getByLabel('Tipo de veículo').selectOption('Truck');
  await page.getByLabel('Quilometragem atual (km)').fill('150000');
  await page.getByLabel('Capacidade dos tanques (litros)').fill('275,5');
  await page.getByRole('button', { name: 'Cadastrar veículo' }).click();
}

test('login com senha errada mostra mensagem clara', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail').fill(ADMIN.email);
  await page.getByLabel('Senha').fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
});

test('administradora vê o menu completo com a identidade visual', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await expect(page.getByAltText('Mascote Nuzda').first()).toBeVisible();
  for (const item of ['Visão geral', 'Veículos', 'Motoristas', 'Abastecimentos', 'Outras despesas', 'Troca de óleo', 'Pneus', 'Manutenções',
    'Checklists semanais', 'Seguros', 'Relatórios', 'Usuários e configurações']) {
    await expect(page.getByRole('navigation', { name: 'Módulos' }).getByRole('link', { name: item, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Veículo 360', exact: true })).toBeVisible();
  // visão geral com indicadores reais do mês
  await expect(page.getByText('Custo total da frota')).toBeVisible();
  await expect(page.getByText('Pontos de atenção')).toBeVisible();
});

test('cadastro de veículo salva no banco, persiste após recarregar e recusa placa duplicada', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const placa = placaAleatoria();
  await cadastrarVeiculo(page, placa.toLowerCase().replace(/^(...)/, '$1-'));
  await expect(page.getByText('cadastrado.')).toBeVisible();
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: '150.000 km' })).toBeVisible();
  await expect(page.getByText('275,50 L')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();

  await cadastrarVeiculo(page, placa);
  await expect(page.getByText('Já existe um veículo com esta placa.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Marca', exact: true })).toHaveValue('Volvo'); // formulário não fecha nem perde os dados
});

test('ficha do veículo: meta de consumo, bloqueio de redução de km, inativação com justificativa e histórico', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const placa = placaAleatoria();
  await cadastrarVeiculo(page, placa);
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();

  // meta de consumo com histórico
  await page.getByRole('button', { name: 'Definir' }).click();
  await page.getByLabel('Média esperada (km/l)').fill('3,5');
  await page.getByLabel('Média mínima aceitável (km/l)').fill('3,0');
  await page.getByRole('button', { name: 'Salvar meta' }).click();
  await expect(page.getByText('3,50 km/l')).toBeVisible();
  await page.getByRole('button', { name: 'Nova meta' }).click();
  await page.getByLabel('Média esperada (km/l)').fill('3,2');
  await page.getByRole('button', { name: 'Salvar meta' }).click();
  await expect(page.getByText('3,20 km/l')).toBeVisible();
  await expect(page.getByText('Metas anteriores (1)')).toBeVisible();

  // redução de km pela edição é recusada pelo banco
  await page.getByRole('link', { name: 'Editar' }).click();
  await page.getByLabel('Quilometragem atual (km)').fill('1000');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText(/não pode ser reduzida/)).toBeVisible();
  await page.getByLabel('Quilometragem atual (km)').fill('151200');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('definition').filter({ hasText: '151.200 km' })).toBeVisible();

  // inativação exige justificativa
  await page.getByRole('button', { name: 'Inativar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Inativar' }).click();
  await expect(page.getByText('Escreva a justificativa')).toBeVisible();
  await page.getByLabel('Justificativa').fill('Veículo vendido em teste automatizado');
  await page.getByRole('dialog').getByRole('button', { name: 'Inativar' }).click();
  await expect(page.getByText('Veículo inativo. O histórico continua preservado')).toBeVisible();
  await expect(page.getByText('Justificativa: Veículo vendido em teste automatizado')).toBeVisible();

  // inativo some da lista padrão e aparece no filtro de inativos
  await page.goto(`/veiculos?q=${placa}`);
  await expect(page.getByText('Nenhum veículo encontrado.')).toBeVisible();
  await page.getByLabel('Filtrar por status').selectOption('inativo');
  await expect(page.getByRole('link', { name: placa })).toBeVisible();
});

test('motoristas: cadastro, duplicidade, alerta de CNH e inativação', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const nome = `Motorista Teste ${sufixo()}`;
  await page.goto('/motoristas');
  await page.getByRole('button', { name: 'Novo motorista' }).click();
  await page.getByLabel('Nome completo').fill(nome);
  await page.getByLabel('Telefone').fill('(65) 99999-1234');
  await page.getByLabel('Categoria da CNH').selectOption('E');
  const em10dias = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('Validade da CNH').fill(em10dias);
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByText('Motorista cadastrado.')).toBeVisible();
  await expect(page.getByRole('cell', { name: nome })).toBeVisible();
  await expect(page.getByText(/Vence em 1[01] dia/).first()).toBeVisible();

  // nome duplicado (mesmo com maiúsculas diferentes)
  await page.getByRole('button', { name: 'Novo motorista' }).click();
  await page.getByLabel('Nome completo').fill(nome.toUpperCase());
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByText('Já existe um motorista com este nome.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  // Central de alertas
  await page.goto('/alertas');
  await expect(page.getByRole('link', { name: nome })).toBeVisible();

  // inativação
  await page.goto('/motoristas');
  await page.getByRole('row', { name: new RegExp(nome) }).getByTitle('Inativar').click();
  await page.getByLabel('Justificativa').fill('Desligado no teste automatizado');
  await page.getByRole('dialog').getByRole('button', { name: 'Inativar' }).click();
  await expect(page.getByText('Motorista inativado. O histórico foi preservado.')).toBeVisible();
  await expect(page.getByRole('cell', { name: nome })).toHaveCount(0);
});

test('perfis: administradora cria gestor e manutenção; cada um vê só o permitido', async ({ page, browser }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const s = sufixo().toLowerCase();
  const usuarios = [
    { nome: `Gestor ${s}`, email: `gestor.${s}@nuzdafrotas.local`, perfil: 'gestor' },
    { nome: `Manutencao ${s}`, email: `manut.${s}@nuzdafrotas.local`, perfil: 'manutencao' },
    { nome: `Proprietaria ${s}`, email: `dona.${s}@nuzdafrotas.local`, perfil: 'administradora' },
  ];
  for (const u of usuarios) {
    await page.goto('/configuracoes');
    await page.getByRole('button', { name: 'Novo usuário' }).click();
    await page.getByRole('textbox', { name: 'Nome', exact: true }).fill(u.nome);
    await page.getByLabel('E-mail (login)').fill(u.email);
    await page.getByRole('combobox', { name: 'Perfil', exact: true }).selectOption(u.perfil);
    await page.getByLabel('Senha inicial').fill('SenhaTeste#123');
    await page.getByRole('button', { name: 'Criar usuário' }).click();
    await expect(page.getByText('Usuário criado.')).toBeVisible();
    await expect(page.getByRole('cell', { name: u.email })).toBeVisible();
  }

  // suporte técnico (primeiro usuário) vê a capacidade do plano no painel
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Capacidade do plano' })).toBeVisible();

  // outra administradora (proprietária): administra, mas não vê a capacidade do plano
  const ctxP = await browser.newContext();
  const p = await ctxP.newPage();
  await entrar(p, usuarios[2].email, 'SenhaTeste#123');
  await expect(p.getByRole('link', { name: 'Usuários e configurações', exact: true })).toBeVisible();
  await expect(p.getByRole('heading', { name: 'Capacidade do plano' })).toHaveCount(0);
  await p.goto('/configuracoes');
  await expect(p.getByRole('button', { name: 'Parâmetros' })).toBeVisible();
  await expect(p.getByRole('button', { name: 'Capacidade' })).toHaveCount(0);
  await p.getByRole('button', { name: 'Parâmetros' }).click();
  await expect(p.getByText('Dias de antecedência para alertar o vencimento da CNH')).toBeVisible();
  await expect(p.getByRole('group', { name: /limite|capacidade/i })).toHaveCount(0);
  await ctxP.close();

    // gestor: sem menu de configurações e bloqueado na rota
  const ctxG = await browser.newContext();
  const g = await ctxG.newPage();
  await entrar(g, usuarios[0].email, 'SenhaTeste#123');
  await expect(g.getByRole('link', { name: 'Motoristas', exact: true })).toBeVisible();
  await expect(g.getByRole('link', { name: 'Usuários e configurações', exact: true })).toHaveCount(0);
  await g.goto('/configuracoes');
  await expect(g.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
  await ctxG.close();

  // manutenção: vê veículos, mas não cadastra; não vê motoristas nem seguros
  const ctxM = await browser.newContext();
  const m = await ctxM.newPage();
  await entrar(m, usuarios[1].email, 'SenhaTeste#123');
  await m.getByRole('link', { name: 'Veículos', exact: true }).click();
  await expect(m.getByRole('heading', { name: 'Veículos' })).toBeVisible();
  await expect(m.getByRole('button', { name: 'Novo veículo' })).toHaveCount(0);
  await expect(m.getByRole('link', { name: 'Motoristas', exact: true })).toHaveCount(0);
  await expect(m.getByRole('link', { name: 'Seguros', exact: true })).toHaveCount(0);
  await m.goto('/veiculos/novo');
  await expect(m.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
  await ctxM.close();

  // desativar acesso: o login deixa de funcionar
  await page.goto('/configuracoes');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('row', { name: new RegExp(usuarios[1].email) }).getByTitle('Desativar acesso').click();
  await expect(page.getByText('Acesso desativado.')).toBeVisible();
  const ctxX = await browser.newContext();
  const x = await ctxX.newPage();
  await x.goto('/');
  await x.getByLabel('E-mail').fill(usuarios[1].email);
  await x.getByLabel('Senha').fill('SenhaTeste#123');
  await x.getByRole('button', { name: 'Entrar' }).click();
  await expect(x.getByRole('alert')).toBeVisible();
  await expect(x.getByRole('heading', { name: /^Olá, / })).toHaveCount(0);
  await ctxX.close();
});

test('alteração simultânea: a segunda pessoa é avisada e nada é sobrescrito', async ({ page, browser }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const placa = placaAleatoria();
  await cadastrarVeiculo(page, placa);
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();
  const url = page.url();

  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await entrar(p2, ADMIN.email, ADMIN.senha);
  await p2.goto(`${url}/editar`);
  await page.goto(`${url}/editar`);

  await page.getByRole('textbox', { name: 'Modelo', exact: true }).fill('Modelo da pessoa 1');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();

  await p2.getByRole('textbox', { name: 'Modelo', exact: true }).fill('Modelo da pessoa 2');
  await p2.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(p2.getByText(/alterado por outra pessoa/)).toBeVisible();
  await ctx2.close();

  await page.reload();
  await expect(page.getByText('Volvo Modelo da pessoa 1')).toBeVisible();
});

test('aviso de alterações não salvas ao sair do formulário', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/veiculos/novo');
  await page.getByRole('textbox', { name: 'Marca', exact: true }).fill('Scania');
  let perguntou = false;
  page.once('dialog', (d) => { perguntou = d.message().includes('alterações não salvas'); d.dismiss(); });
  await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
  await expect.poll(() => perguntou).toBe(true);
  await expect(page.getByRole('textbox', { name: 'Marca', exact: true })).toHaveValue('Scania');
});

test('parâmetros e capacidade de armazenamento', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Parâmetros' }).click();
  const linha = page.getByRole('group', { name: 'Dias de antecedência para alertar o vencimento da CNH' });
  const novoValor = (await linha.getByRole('textbox').inputValue()) === '31' ? '32' : '31';
  await linha.getByRole('textbox').fill(novoValor);
  await linha.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Parâmetro salvo.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Parâmetros' }).click();
  await expect(page.getByRole('group', { name: 'Dias de antecedência para alertar o vencimento da CNH' }).getByRole('textbox')).toHaveValue(novoValor);
  await page.getByRole('button', { name: 'Capacidade' }).click();
  await expect(page.getByText('Banco de dados')).toBeVisible();
  await expect(page.getByText(/MB de 500,0 MB/)).toBeVisible();
});

test('Veículo 360 lista as placas e abre o detalhe do veículo', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  const placa = placaAleatoria();
  await cadastrarVeiculo(page, placa);
  await expect(page.getByText('cadastrado.')).toBeVisible();
  await page.getByRole('link', { name: 'Veículo 360', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Veículo 360' })).toBeVisible();
  await page.getByLabel('Buscar placa ou modelo').fill(placa);
  await page.getByRole('button', { name: placa }).click();
  await expect(page.getByRole('heading', { name: placa, level: 2 })).toBeVisible();
  await expect(page.getByText('Hodômetro')).toBeVisible();
  await expect(page.getByText('150.000 km').first()).toBeVisible();
  await page.getByRole('link', { name: 'Abrir ficha completa' }).click();
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();
});
