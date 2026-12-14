import { describe, expect, it } from 'vitest';
import { formatarData, formatarKm, formatarMoeda, lerDecimal, formatarLitros, INDISPONIVEL, decimalParaCampo } from './formatos';
import { exibirPlaca, normalizarPlaca, placaValida, chassiValido, renavamValido, cnhValida, formatarTelefone } from './validacoes';
import { mensagemErro } from './erros';

describe('formatos brasileiros', () => {
  it('moeda em reais', () => expect(formatarMoeda(1234.5)).toBe('R$ 1.234,50'));
  it('quilometragem com separador de milhar', () => expect(formatarKm(150000)).toBe('150.000 km'));
  it('litros com duas casas', () => expect(formatarLitros(120)).toBe('120,00 L'));
  it('data DD/MM/AAAA sem erro de fuso', () => expect(formatarData('2026-01-01')).toBe('01/01/2026'));
  it('sem dado mostra indisponível, não zero', () => {
    expect(formatarMoeda(null)).toBe(INDISPONIVEL);
    expect(formatarKm(undefined)).toBe(INDISPONIVEL);
  });
  it('lê decimal digitado no padrão brasileiro', () => {
    expect(lerDecimal('1.234,56')).toBe(1234.56);
    expect(lerDecimal('3,5')).toBe(3.5);
    expect(lerDecimal('')).toBeNull();
    expect(lerDecimal('abc')).toBeNaN();
    expect(decimalParaCampo(3.5)).toBe('3,5');
  });
});

describe('validações', () => {
  it('padroniza placas', () => {
    expect(normalizarPlaca('abc-1d23')).toBe('ABC1D23');
    expect(placaValida('ABC-1234')).toBe(true);
    expect(placaValida('ABC1D23')).toBe(true);
    expect(placaValida('AB12345')).toBe(false);
    expect(exibirPlaca('abc1234')).toBe('ABC-1234');
    expect(exibirPlaca('abc1d23')).toBe('ABC1D23');
  });
  it('documentos', () => {
    expect(renavamValido('123.456.789-01')).toBe(true);
    expect(chassiValido('9BWZZZ377VT004251')).toBe(true);
    expect(chassiValido('9BWZZZ377VT00425I')).toBe(false);
    expect(cnhValida('12345678901')).toBe(true);
    expect(formatarTelefone('65999991234')).toBe('(65) 99999-1234');
  });
});

describe('mensagens de erro', () => {
  it('traduz placa duplicada', () =>
    expect(mensagemErro({ message: 'duplicate key value violates unique constraint "veiculos_placa_key"' }))
      .toBe('Já existe um veículo com esta placa.'));
  it('traduz falta de permissão', () =>
    expect(mensagemErro({ code: '42501', message: 'x' })).toBe('Você não tem permissão para esta ação.'));
  it('traduz falha de rede', () =>
    expect(mensagemErro(new TypeError('Failed to fetch'))).toContain('nada foi salvo'));
});
