import { describe, expect, it } from 'vitest';
import { compararCobertura, extrairDadosApolice, variacao } from './seguros';

const c = (situacao: string, limite: number | null = null, franquia: number | null = null) => ({ situacao, limite, franquia });

describe('compararCobertura', () => {
  it('não informada na proposta nunca vira excluída', () => {
    expect(compararCobertura(c('contratada', 100, 10), c('nao_informada'))).toBe('nao_confirmada');
  });
  it('contratada que passa a não contratada é excluída', () => {
    expect(compararCobertura(c('contratada'), c('nao_contratada'))).toBe('excluida');
  });
  it('franquia menor ou limite maior é ampliada; o contrário é reduzida', () => {
    expect(compararCobertura(c('contratada', 100, 10), c('contratada', 100, 8))).toBe('ampliada');
    expect(compararCobertura(c('contratada', 100, 10), c('contratada', 120, 10))).toBe('ampliada');
    expect(compararCobertura(c('contratada', 100, 10), c('contratada', 100, 12))).toBe('reduzida');
    expect(compararCobertura(c('contratada', 100, 10), c('contratada', 120, 12))).toBe('alterada');
    expect(compararCobertura(c('contratada', 100, 10), c('contratada', 100, 10))).toBe('mantida');
  });
  it('nova contratação é incluída; sem dado na atual fica não confirmada', () => {
    expect(compararCobertura(c('nao_contratada'), c('contratada', 50))).toBe('incluida');
    expect(compararCobertura(c('nao_informada'), c('contratada', 50))).toBe('nao_confirmada');
  });
});

describe('variacao', () => {
  it('calcula diferença e percentual do prêmio', () => {
    expect(variacao(1000, 1100)).toEqual({ valor: 100, pct: 10 });
    expect(variacao(null, 1100)).toBeNull();
  });
});

describe('extrairDadosApolice', () => {
  it('acha número, seguradora, corretora, vigência, prêmio, placas e franquias com a página', () => {
    const d = extrairDadosApolice([
      'APÓLICE Nº 0531.22.123456-7   Seguradora: Exemplo Seguros S.A.  CNPJ 00.000.000/0001-00\nCorretora: Corretora Teste Ltda  SUSEP 123',
      'Vigência: das 24h de 01/01/2027 às 24h de 01/01/2028\nPrêmio total R$ 12.345,67\nVeículo placa ABC-1D23 Franquia casco R$ 8.500,00\nPlaca XYZ9876',
    ]);
    expect(d.textoEncontrado).toBe(true);
    expect(d.numero).toMatchObject({ valor: '0531.22.123456-7', pagina: 1 });
    expect(d.seguradora?.valor).toBe('Exemplo Seguros S.A.');
    expect(d.corretora?.valor).toBe('Corretora Teste Ltda');
    expect(d.vigenciaInicio).toMatchObject({ valor: '2027-01-01', pagina: 2 });
    expect(d.vigenciaFim?.valor).toBe('2028-01-01');
    expect(d.premio).toMatchObject({ valor: 12345.67, pagina: 2 });
    expect(d.placas.map((p) => p.valor)).toEqual(['ABC1D23', 'XYZ9876']);
    expect(d.franquias[0]).toMatchObject({ valor: 8500, pagina: 2 });
  });
  it('número de apólice com letras e números', () => {
    expect(extrairDadosApolice(['Dados da apólice em PDF. Apólice nº AB12345C emitida.']).numero?.valor).toBe('AB12345C');
  });
  it('PDF sem texto (escaneado) é sinalizado', () => {
    expect(extrairDadosApolice(['', '  ']).textoEncontrado).toBe(false);
  });
});
