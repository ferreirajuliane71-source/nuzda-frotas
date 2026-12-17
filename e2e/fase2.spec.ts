import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { ADMIN, entrar, garantirAdmin, placaAleatoria, sufixo } from './apoio';

// Fase 2 — Controle de despesas. Um veículo e um motorista criados pela tela percorrem todos os módulos.
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await garantirAdmin(); });

const placa = placaAleatoria();
const CUPOM = path.join(import.meta.dirname, 'arquivos', 'cupom-teste.jpg');

/** Confere que a foto do comprovante abriu (imagem carregada e reduzida para no máximo 1600 px) */
async function comprovanteAbre(page: Page, linha: ReturnType<Page['getByRole']>) {
  await linha.getByRole('button', { name: 'Ver comprovante' }).click();
  const img = page.getByRole('dialog').getByRole('img', { name: 'Foto do comprovante' });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await img.evaluate((i: HTMLImageElement) => Math.max(i.naturalWidth, i.naturalHeight))).toBeLessThanOrEqual(1600);
  await page.keyboard.press('Escape');
}
const motorista = `Motorista Despesas ${sufixo()}`;

function diasAtras(n: number) {
  const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Escolhe a opção do <select> pelo texto visível (parcial) */
async function escolher(page: Page, rotulo: string, texto: string, escopo = page.getByRole('dialog')) {
  const campo = escopo.getByRole('combobox', { name: rotulo, exact: true });
  const valor = await campo.locator('option', { hasText: texto }).first().getAttribute('value');
  await campo.selectOption(valor!);
}

/** Espera a mensagem de sucesso; se aparecer erro, o teste falha mostrando o texto do erro */
async function salvo(page: Page, texto: string) {
  const avisos = page.locator('[aria-live="polite"]');
  await expect(avisos).toContainText(/\S/, { timeout: 10_000 });
  await expect(avisos).toContainText(texto);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('prepara veículo com meta de consumo e motorista', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/veiculos/novo');
  await page.getByRole('textbox', { name: 'Placa', exact: true }).fill(placa);
  await page.getByRole('textbox', { name: 'Marca', exact: true }).fill('Volvo');
  await page.getByRole('textbox', { name: 'Modelo', exact: true }).fill('VM 270');
  await page.getByLabel('Tipo de veículo').selectOption('Truck');
  await page.getByLabel('Quilometragem atual (km)').fill('150000');
  await page.getByLabel('Capacidade dos tanques (litros)').fill('400');
  await page.getByLabel('Troca de óleo a cada (km)').fill('10000');
  await page.getByRole('button', { name: 'Cadastrar veículo' }).click();
  await expect(page.getByRole('heading', { name: placa })).toBeVisible();
  await page.getByRole('button', { name: 'Definir' }).click();
  await page.getByLabel('Média esperada (km/l)').fill('4');
  await page.getByRole('button', { name: 'Salvar meta' }).click();
  await expect(page.getByText('4,00 km/l')).toBeVisible();

  await page.goto('/motoristas');
  await page.getByRole('button', { name: 'Novo motorista' }).click();
  await page.getByLabel('Nome completo').fill(motorista);
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByText('Motorista cadastrado.')).toBeVisible();
});

test('abastecimentos: total automático, consumo tanque cheio a tanque cheio e sinaleiro', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('link', { name: 'Abastecimentos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Abastecimentos' })).toBeVisible();

  const lancar = async (data: string, km: string, litros: string, preco: string) => {
    await page.getByRole('button', { name: 'Novo abastecimento' }).click();
    const dlg = page.getByRole('dialog');
    await escolher(page, 'Placa', placa);
    await escolher(page, 'Motorista', motorista);
    await dlg.getByLabel('Data').fill(data);
    await dlg.getByLabel('Quilometragem').fill(km);
    await dlg.getByLabel('Litros').fill(litros);
    await dlg.getByLabel('Valor por litro (R$)').fill(preco);
    await dlg.getByLabel('Encheu o tanque').check();
    return dlg;
  };
  // 1º tanque cheio
  let dlg = await lancar(diasAtras(3), '150000', '200', '6,00');
  await expect(dlg.getByLabel('Valor total (R$)')).toHaveValue('1200');
  await expect(dlg.getByText('Litros × valor por litro = R$ 1.200,00')).toBeVisible();
  await dlg.getByRole('button', { name: 'Salvar abastecimento' }).click();
  await salvo(page, 'Abastecimento registrado.');
  // 2º tanque cheio: 900 km com 200 L = 4,50 km/l (meta 4,00 → verde; esperado 225 L → economia 25 L × R$ 6,00 = R$ 150,00)
  dlg = await lancar(diasAtras(0), '150900', '200', '6,00');
  await dlg.getByRole('button', { name: 'Salvar abastecimento' }).click();
  await salvo(page, 'Abastecimento registrado.');
  await page.locator('main').getByLabel('De', { exact: true }).fill(diasAtras(3));
  await escolher(page, 'Placa', placa, page.locator('main'));
  await expect(page.getByRole('cell', { name: 'R$ 1.200,00' })).toHaveCount(2);

  await page.getByRole('tab', { name: 'Consumo' }).click();
  const linha = page.getByRole('row', { name: new RegExp(placa) });
  await expect(linha.getByText('4,50 km/l')).toBeVisible();
  await expect(linha.getByText('Economia R$ 150,00')).toBeVisible();
  await expect(linha.getByText('Dentro do esperado')).toBeVisible();

  // correção exige motivo
  await page.getByRole('tab', { name: 'Lançamentos' }).click();
  await page.getByRole('row', { name: new RegExp(`${placa}.*150\\.900 km`) }).getByTitle('Corrigir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar correção' }).click();
  await expect(page.getByText('Informe o motivo da correção (mínimo 5 caracteres).')).toBeVisible();
  // no painel o comprovante é opcional e pode ser anexado depois, pela correção
  await page.getByRole('dialog').getByLabel('Motivo da correção').fill('Cupom chegou depois');
  await page.getByRole('dialog').getByLabel('Comprovante', { exact: true }).setInputFiles(CUPOM);
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar correção' }).click();
  await salvo(page, 'Abastecimento corrigido.');
  await comprovanteAbre(page, page.getByRole('row', { name: new RegExp(`${placa}.*150\\.900 km`) }));
});

test('link do motorista: sem login registra abastecimento e o painel identifica a origem', async ({ page, browser }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/abastecimentos?aba=link');
  const campo = page.getByLabel('Endereço do link do motorista');
  await expect(campo).toHaveValue(/\/m\/[0-9a-f]{64}$/);
  const url = await campo.inputValue();

  const ctx = await browser.newContext();
  const m = await ctx.newPage();
  await m.goto('/m/codigo-errado');
  await expect(m.getByText(/Link inválido ou desativado/)).toBeVisible();

  await m.goto(url);
  await m.getByRole('button', { name: /Registrar abastecimento/ }).click();
  await m.getByRole('button', { name: 'Enviar abastecimento' }).click();
  await expect(m.getByText('Escolha o seu nome.')).toBeVisible();
  await m.getByLabel('Procurar nome').fill(motorista.split(' ').pop()!);
  await escolher(m, 'Seu nome', motorista, m.locator('body'));
  await escolher(m, 'Placa', placa, m.locator('body'));
  await m.getByLabel('Km do painel').fill('151500');
  await m.getByLabel('Litros').fill('100');
  await m.getByLabel('Valor por litro').fill('6,10');
  await expect(m.getByText('R$ 610,00')).toBeVisible();
  await m.getByRole('button', { name: 'Não, parcial' }).click();
  // foto do comprovante é obrigatória no link
  await m.getByRole('button', { name: 'Enviar abastecimento' }).click();
  await expect(m.getByText('Tire a foto do comprovante do abastecimento.')).toBeVisible();
  await m.getByLabel('Foto do comprovante').setInputFiles(CUPOM);
  await expect(m.getByRole('img', { name: 'Foto do comprovante' })).toBeVisible();
  await expect(m.getByText('Trocar foto')).toBeVisible();
  await m.getByRole('button', { name: 'Enviar abastecimento' }).click();
  await expect(m.getByRole('heading', { name: 'Abastecimento enviado!' })).toBeVisible();
  // o motorista não vê valores da frota nem o menu administrativo
  await expect(m.getByText('Despesas')).toHaveCount(0);
  await ctx.close();

  await page.goto('/abastecimentos');
  const linha = page.getByRole('row', { name: new RegExp(`${placa}.*151\\.500 km`) });
  await expect(linha.getByText('Enviado pelo motorista')).toBeVisible();
  await expect(linha.getByText('R$ 610,00')).toBeVisible();
  await comprovanteAbre(page, linha);
});

test('manutenção: conclusão exige dados da realização', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.getByRole('link', { name: 'Manutenções', exact: true }).click();
  await page.getByRole('button', { name: 'Nova manutenção' }).click();
  await escolher(page, 'Placa', placa);
  await page.getByRole('dialog').getByRole('combobox', { name: 'Categoria', exact: true }).selectOption('freios');
  await page.getByLabel('Descrição do problema').fill('Pastilha de freio gasta');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Manutenção registrada.')).toBeVisible();

  const linha = page.getByRole('row', { name: new RegExp(`${placa}.*Freios`) });
  await linha.getByTitle('Concluir').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Concluir manutenção' }).click();
  await expect(dlg.getByText('Descreva os serviços realizados.')).toBeVisible();
  await dlg.getByLabel('Peças (R$)').fill('400');
  await dlg.getByLabel('Mão de obra (R$)').fill('170');
  await expect(dlg.getByLabel('Valor total efetivo (R$)')).toHaveValue('570');
  await dlg.getByLabel('Serviços realizados').fill('Troca das pastilhas dianteiras');
  await dlg.getByRole('button', { name: 'Concluir manutenção' }).click();
  await expect(page.getByText('Manutenção concluída.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('concluida');
  await expect(page.getByRole('row', { name: new RegExp(`${placa}.*Concluída`) }).getByText('R$ 570,00')).toBeVisible();
});

test('troca de óleo, pneus e outras despesas', async ({ page }) => {
  await entrar(page, ADMIN.email, ADMIN.senha);
  await page.goto('/troca-de-oleo');
  await page.getByRole('tab', { name: 'Histórico de trocas' }).click();
  await page.getByRole('button', { name: 'Registrar troca de óleo' }).click();
  let dlg = page.getByRole('dialog');
  await escolher(page, 'Placa', placa);
  await expect(dlg.getByLabel('Próxima troca a cada (km)')).toHaveValue('10000'); // veio do cadastro do veículo
  await dlg.getByLabel('Quilometragem').fill('151600');
  await dlg.getByLabel('Valor do óleo (R$)').fill('300');
  await dlg.getByLabel('Valor dos filtros (R$)').fill('80');
  await dlg.getByLabel('Mão de obra (R$)').fill('50');
  await expect(dlg.getByText('R$ 430,00')).toBeVisible();
  await expect(dlg.getByText('Próxima troca em 161.600 km')).toBeVisible();
  await dlg.getByRole('button', { name: 'Salvar troca' }).click();
  await expect(page.getByText('Troca de óleo registrada.')).toBeVisible();
  await page.getByRole('tab', { name: 'Situação' }).click();
  await expect(page.getByRole('row', { name: new RegExp(placa) }).getByText('Em dia')).toBeVisible();

  await page.goto('/pneus');
  await page.getByRole('button', { name: 'Registrar serviço de pneu' }).click();
  dlg = page.getByRole('dialog');
  await escolher(page, 'Placa', placa);
  await dlg.getByRole('combobox', { name: 'Tipo de serviço', exact: true }).selectOption('compra');
  await dlg.getByLabel('Quantidade').fill('2');
  await dlg.getByLabel('Valor unitário (R$)').fill('1500');
  await expect(dlg.getByLabel('Valor total (R$)')).toHaveValue('3000');
  await dlg.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByText('Serviço de pneu registrado.')).toBeVisible();

  await page.getByRole('link', { name: 'Outras despesas', exact: true }).click();
  await page.getByRole('button', { name: 'Nova despesa' }).click();
  dlg = page.getByRole('dialog');
  await escolher(page, 'Placa', placa);
  await dlg.getByRole('combobox', { name: 'Categoria', exact: true }).selectOption('lavagem');
  await dlg.getByLabel('Descrição').fill('Lavagem completa');
  await dlg.getByLabel('Valor (R$)').fill('150');
  await dlg.getByRole('button', { name: 'Salvar despesa' }).click();
  await expect(page.getByText('Despesa registrada.')).toBeVisible();

  // ficha do veículo: leituras de todos os módulos e despesas do mês sem contar duas vezes
  // 1.200 + 1.200 + 610 (combustível) + 430 (óleo) + 3.000 (pneus) + 570 (manutenção) + 150 (lavagem) = 7.160
  // (o 1º abastecimento foi há 3 dias; se cair no mês anterior, o total do mês é 5.960)
  await page.goto('/veiculos');
  await page.getByRole('link', { name: placa }).click();
  await expect(page.getByRole('heading', { name: /Quilometragem \(todas as leituras\)/ })).toBeVisible();
  for (const origem of ['Abastecimento', 'Troca de óleo', 'Cadastro do veículo']) {
    await expect(page.getByRole('cell', { name: new RegExp(`^${origem}`) }).first()).toBeVisible();
  }
  const mesmoMes = diasAtras(3).slice(0, 7) === diasAtras(0).slice(0, 7);
  await expect(page.getByText(mesmoMes ? 'R$ 7.160,00' : 'R$ 5.960,00').first()).toBeVisible();
  await expect(page.getByText('Em dia')).toBeVisible();
});
