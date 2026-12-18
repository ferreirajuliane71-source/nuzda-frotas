import { describe, expect, it } from 'vitest';
import { consumoPorVeiculo, custoPorVeiculo, indicadoresFinanceiros, janelaEvolucao, mesesEntre, seriePorMes, variacao, type PainelGerencial } from './gerencial';
import { textoCelula, totaisSecao } from './relatorio';

const painel: PainelGerencial = {
  de: '2026-11-01', ate: '2026-12-31',
  despesas: [
    { mes: '2026-11', veiculo_id: 'A', categoria: 'combustivel', valor: 2400, qtd: 3 },
    { mes: '2026-11', veiculo_id: 'A', categoria: 'troca_oleo', valor: 350, qtd: 1 },
    { mes: '2026-11', veiculo_id: 'A', categoria: 'filtros', valor: 80, qtd: 1 },
    { mes: '2026-11', veiculo_id: 'B', categoria: 'manutencao_corretiva', valor: 1000, qtd: 1 },
    { mes: '2026-11', veiculo_id: null, categoria: 'seguros', valor: 300, qtd: 1 },
    { mes: '2026-12', veiculo_id: 'A', categoria: 'combustivel', valor: 600, qtd: 1 },
  ],
  km: [{ mes: '2026-11', veiculo_id: 'A', km: 900, leituras: 3 }, { mes: '2026-12', veiculo_id: 'A', km: 600, leituras: 1 }],
  consumo: [{ mes: '2026-11', veiculo_id: 'A', distancia: 900, litros: 200, intervalos: 1 }],
  abastecimentos: [{ mes: '2026-11', veiculo_id: 'A', litros: 400, valor: 2400, qtd: 3 }],
  manutencoes: { concluidas: 1, orcado: 900, realizado: 1000, orcado_em_aberto: 0 },
  seguros: { premio_contratado: 1200, pago: 300, a_pagar: 900 },
};

describe('gestão gerencial', () => {
  it('soma os grupos sem misturar categorias e calcula custo por km', () => {
    const f = indicadoresFinanceiros(painel, 2);
    expect(f.total).toBe(4730);
    expect(f.combustivel).toBe(3000);
    expect(f.oleo).toBe(430);
    expect(f.corretiva).toBe(1000);
    expect(f.seguros).toBe(300);
    expect(f.km).toBe(1500);
    expect(f.custoKm).toBeCloseTo(4730 / 1500);
    expect(f.consumo).toBe(4.5);
    expect(f.custoMedioVeiculo).toBe(2365);
  });
  it('sem leituras, km, consumo e custo por km ficam indisponíveis (null), nunca zero', () => {
    const f = indicadoresFinanceiros({ ...painel, km: [], consumo: [] }, 0);
    expect(f.km).toBeNull();
    expect(f.consumo).toBeNull();
    expect(f.custoKm).toBeNull();
    expect(f.custoMedioVeiculo).toBeNull();
  });
  it('filtro de categoria', () => {
    expect(indicadoresFinanceiros(painel, 2, 'combustivel').total).toBe(3000);
  });
  it('custo por veículo deixa o seguro da frota fora das placas', () => {
    const r = custoPorVeiculo(painel);
    expect(r.map((x) => x.veiculo_id)).toEqual(['A', 'B']);
    expect(r[0].total).toBe(3430);
    expect(r[0].custoKm).toBeCloseTo(3430 / 1500);
    expect(r[1].km).toBeNull();
  });
  it('meses, janela de 12 meses e série mensal', () => {
    expect(mesesEntre('2026-11-15', '2027-02-03')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(janelaEvolucao('2026-12-01', '2026-12-17')).toEqual({ de: '2026-01-01', ate: '2026-12-17' });
    expect(janelaEvolucao('2024-01-01', '2026-12-17').de).toBe('2024-01-01');
    expect(seriePorMes(painel.despesas, ['2026-10', '2026-11', '2026-12'], (x) => x.valor)).toEqual([0, 4130, 600]);
  });
  it('consumo por veículo e variação', () => {
    expect(consumoPorVeiculo(painel.consumo)).toEqual([{ veiculo_id: 'A', kml: 4.5, distancia: 900, litros: 200 }]);
    expect(variacao(110, 100)).toBeCloseTo(10);
    expect(variacao(10, 0)).toBeNull();
  });
});

describe('relatórios', () => {
  it('formata as células no padrão brasileiro', () => {
    expect(textoCelula({ titulo: 'x', valor: () => 0, tipo: 'moeda' }, 1234.5)).toBe('R$ 1.234,50');
    expect(textoCelula({ titulo: 'x', valor: () => 0, tipo: 'data' }, '2026-12-17')).toBe('17/12/2026');
    expect(textoCelula({ titulo: 'x', valor: () => 0, tipo: 'pct' }, 12.345)).toBe('12,3%');
    expect(textoCelula({ titulo: 'x', valor: () => 0 }, null)).toBe('—');
  });
  it('linha de total soma só as colunas de valor', () => {
    const tot = totaisSecao({ linhas: [{ a: 'X', v: 10, km: 5 }, { a: 'Y', v: 2.5, km: 1 }], colunas: [
      { titulo: 'A', valor: (l: { a: string }) => l.a }, { titulo: 'V', valor: (l: { v: number }) => l.v, tipo: 'moeda' },
      { titulo: 'Km', valor: (l: { km: number }) => l.km, tipo: 'km', somar: false }] });
    expect(tot).toEqual(['Total', 12.5, null]);
  });
});
