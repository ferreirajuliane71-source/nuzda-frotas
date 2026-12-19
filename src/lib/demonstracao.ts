import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export interface SituacaoDemo { carregados: boolean; carregado_em: string | null; veiculos: number; motoristas: number; apolices: number }

/** Situação dos dados de demonstração (homologação). Recarrega quando alguém carrega ou remove. */
export async function buscarSituacaoDemo(): Promise<SituacaoDemo | null> {
  const { data, error } = await supabase.rpc('dados_demo_situacao');
  if (error || !data) return null;
  return data as SituacaoDemo;
}

const EVENTO = 'nuzda-demo-mudou';
export function avisarMudancaDemo() { window.dispatchEvent(new Event(EVENTO)); }

export function useSituacaoDemo() {
  const [situacao, setSituacao] = useState<SituacaoDemo | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => buscarSituacaoDemo().then((s) => { if (vivo) setSituacao(s); });
    ler();
    window.addEventListener(EVENTO, ler);
    return () => { vivo = false; window.removeEventListener(EVENTO, ler); };
  }, []);
  return situacao;
}
