import { describe, expect, it } from 'vitest';
import { gerarCsv } from './exportar';

describe('gerarCsv', () => {
  it('usa ponto e vírgula, vírgula decimal e protege textos com separador', () => {
    const csv = gerarCsv<{ a: string; b: number | null }>(
      [{ titulo: 'Posto', valor: (l) => l.a }, { titulo: 'Litros', valor: (l) => l.b }],
      [{ a: 'Posto "Boa Viagem"; BR-116', b: 150.5 }, { a: 'Simples', b: null }],
    );
    expect(csv).toBe('Posto;Litros\r\n"Posto ""Boa Viagem""; BR-116";150,5\r\nSimples;');
  });
});
