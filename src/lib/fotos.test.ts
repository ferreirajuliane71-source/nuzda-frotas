import { describe, expect, it } from 'vitest';
import { dimensoes } from './fotos';

describe('dimensoes', () => {
  it('mantém fotos pequenas como estão', () => {
    expect(dimensoes(800, 600, 1600)).toEqual({ largura: 800, altura: 600 });
  });
  it('reduz pelo maior lado mantendo a proporção', () => {
    expect(dimensoes(4000, 3000, 1600)).toEqual({ largura: 1600, altura: 1200 });
    expect(dimensoes(3000, 4000, 1600)).toEqual({ largura: 1200, altura: 1600 });
  });
});
