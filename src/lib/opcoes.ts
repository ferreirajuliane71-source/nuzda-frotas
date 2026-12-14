import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export interface OpcaoVeiculo { id: string; placa: string; marca: string; modelo: string; combustivel: string; km_atual: number;
  status: string; capacidade_tanque_l: number | null; oleo_intervalo_km: number | null; oleo_intervalo_meses: number | null }
export interface OpcaoMotorista { id: string; nome_completo: string; ativo: boolean }

/** Veículos para listas de escolha (inclui inativos para exibir histórico; o formulário filtra). */
export function useVeiculosOpcoes() {
  const [lista, setLista] = useState<OpcaoVeiculo[]>([]);
  useEffect(() => {
    supabase.from('veiculos')
      .select('id, placa, marca, modelo, combustivel, km_atual, status, capacidade_tanque_l, oleo_intervalo_km, oleo_intervalo_meses')
      .order('placa').then(({ data }) => setLista((data ?? []) as OpcaoVeiculo[]));
  }, []);
  return lista;
}

/** Motoristas: gestão vê o cadastro; manutenção vê só nome e contato. */
export function useMotoristasOpcoes() {
  const { pode } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [lista, setLista] = useState<OpcaoMotorista[]>([]);
  useEffect(() => {
    const tabela = gestao ? 'motoristas' : 'motoristas_contato';
    supabase.from(tabela).select('id, nome_completo, ativo').order('nome_completo')
      .then(({ data }) => setLista((data ?? []) as OpcaoMotorista[]));
  }, [gestao]);
  return lista;
}

/** Primeiro e último dia do mês atual (Brasília), AAAA-MM-DD */
export function mesAtual(): { de: string; ate: string } {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const [a, m] = hoje.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${a}-${String(m).padStart(2, '0')}-01`, ate: `${a}-${String(m).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}` };
}
