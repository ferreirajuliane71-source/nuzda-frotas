import { supabase } from './supabase';
import { mensagemErro } from './erros';

/**
 * Inclui (atual = null) ou corrige um registro com controle de versão.
 * Correção envia o motivo, que o banco grava no histórico.
 * Retorna mensagem de erro amigável ou null quando deu certo.
 */
export async function gravarRegistro(tabela: string, atual: { id: string; versao: number } | null,
  dados: Record<string, unknown>, motivo?: string): Promise<{ erro: string | null; id?: string }> {
  const r = atual
    ? await supabase.from(tabela).update(motivo !== undefined ? { ...dados, motivo_alteracao: motivo.trim() } : dados)
      .eq('id', atual.id).eq('versao', atual.versao).select('id')
    : await supabase.from(tabela).insert(dados).select('id');
  if (r.error) return { erro: mensagemErro(r.error) };
  if (!r.data?.length) return { erro: 'Este registro foi alterado por outra pessoa. Recarregue a página e tente de novo.' };
  return { erro: null, id: (r.data[0] as { id: string }).id };
}

/** Lê um valor em reais opcional do formulário: vazio = 0 */
export function numeroOuZero(n: number | null): number {
  return n == null || Number.isNaN(n) ? 0 : n;
}
