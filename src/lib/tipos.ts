export type Perfil = 'administradora' | 'gestor' | 'manutencao';
export type StatusVeiculo = 'disponivel' | 'em_manutencao' | 'indisponivel' | 'inativo';

export interface Usuario {
  id: string; nome: string; email: string; perfil: Perfil; ativo: boolean; suporte_tecnico: boolean;
  criado_em: string; atualizado_em: string; versao: number;
}

export interface Veiculo {
  id: string; placa: string; marca: string; modelo: string;
  ano_fabricacao: number | null; ano_modelo: number | null; tipo_veiculo: string; combustivel: string;
  renavam: string | null; chassi: string | null; km_atual: number; data_aquisicao: string | null;
  capacidade_carga_kg: number | null; capacidade_tanque_l: number | null; tipo_carroceria: string | null;
  bau_refrigerado: boolean; refrigeracao_consome_combustivel: boolean; alimentacao_refrigeracao: string | null;
  motorista_habitual_id: string | null; sujeito_checklist: boolean; observacoes: string | null;
  caracteristicas_operacionais: string | null; status: StatusVeiculo;
  oleo_intervalo_km: number | null; oleo_intervalo_meses: number | null;
  criado_em: string; atualizado_em: string; versao: number;
}

export interface MetaConsumo {
  id: string; veiculo_id: string; media_esperada_kml: number; media_minima_kml: number | null;
  tolerancia_pct: number; km_referencia: number | null; vigente_desde: string; vigente_ate: string | null;
  observacoes: string | null; criado_em: string;
}

export interface Motorista {
  id: string; nome_completo: string; telefone: string | null; email: string | null;
  cnh_numero: string | null; cnh_categoria: string | null; cnh_validade: string | null;
  veiculo_habitual_id: string | null; observacoes: string | null; ativo: boolean;
  criado_em: string; atualizado_em: string; versao: number;
}

export interface Configuracao { chave: string; valor: unknown; descricao: string; atualizado_em: string }

export interface RegistroAuditoria {
  id: number; tabela: string; registro_id: string; acao: string; usuario_id: string | null;
  em: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; justificativa: string | null;
}

export const NOME_PERFIL: Record<Perfil, string> = {
  administradora: 'Administradora do sistema',
  gestor: 'Proprietária / gestor da frota',
  manutencao: 'Responsável pela manutenção',
};

export const NOME_STATUS: Record<StatusVeiculo, string> = {
  disponivel: 'Disponível',
  em_manutencao: 'Em manutenção',
  indisponivel: 'Indisponível',
  inativo: 'Inativo',
};

export const COMBUSTIVEIS: Record<string, string> = {
  diesel_s10: 'Diesel S10',
  diesel_s500: 'Diesel S500',
  gasolina: 'Gasolina',
  etanol: 'Etanol',
  flex: 'Flex',
  gnv: 'GNV',
  outro: 'Outro',
};

export const TIPOS_VEICULO = ['VUC', '3/4', 'Toco', 'Truck', 'Bitruck', 'Cavalo mecânico', 'Carreta', 'Utilitário', 'Outro'];
export const CATEGORIAS_CNH = ['A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE'];
