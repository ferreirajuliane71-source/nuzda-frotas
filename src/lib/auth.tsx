import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Perfil, Usuario } from './tipos';

interface EstadoAuth {
  carregando: boolean;
  sessao: Session | null;
  usuario: Usuario | null;
  semPerfil: boolean;
  sair: () => Promise<void>;
  pode: (...perfis: Perfil[]) => boolean;
  /** Suporte técnico (quem mantém o sistema): vê a capacidade do plano. Conferido também no banco. */
  suporte: boolean;
}

const Ctx = createContext<EstadoAuth | null>(null);

export function ProvedorAuth({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [semPerfil, setSemPerfil] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const idUsuario = sessao?.user.id;
  useEffect(() => {
    let cancelado = false;
    async function carregar() {
      if (!idUsuario) {
        setUsuario(null);
        setSemPerfil(false);
        setCarregando(false);
        return;
      }
      setCarregando(true);
      const { data } = await supabase.from('usuarios').select('*').eq('id', idUsuario).maybeSingle();
      if (cancelado) return;
      const u = (data as Usuario | null) ?? null;
      setUsuario(u && u.ativo ? u : null);
      setSemPerfil(!u || !u.ativo);
      setCarregando(false);
    }
    carregar();
    return () => { cancelado = true; };
  }, [idUsuario]);

  const valor: EstadoAuth = {
    carregando,
    sessao,
    usuario,
    semPerfil,
    sair: async () => { await supabase.auth.signOut(); },
    pode: (...perfis) => Boolean(usuario && perfis.includes(usuario.perfil)),
    suporte: Boolean(usuario?.suporte_tecnico),
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do ProvedorAuth');
  return c;
}
