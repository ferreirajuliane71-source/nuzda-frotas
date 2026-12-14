import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configurado = Boolean(url && chave);

// A sessão do login fica guardada pelo próprio Supabase Auth no navegador.
// Nenhum dado do sistema é guardado no navegador: tudo vem do banco.
export const supabase = createClient(url ?? 'http://configure-o-env', chave ?? 'configure-o-env', {
  auth: { persistSession: true, autoRefreshToken: true },
});
