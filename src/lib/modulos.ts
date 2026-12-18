import {
  LayoutDashboard, Gauge, Truck, IdCard, Fuel, Droplet, CircleDot, Wrench, ClipboardCheck, ShieldCheck, FileBarChart, Settings, Receipt, Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Perfil } from './tipos';

export interface Modulo {
  rota: string;
  nome: string;
  icone: LucideIcon;
  cor: string;   // cor do ícone colorido
  corEscura?: string; // cor do ícone no tema escuro, quando a original fica apagada
  perfis: Perfil[];
  fase: number;  // fase do plano em que o módulo fica pronto
  grupo: string; // título da seção no menu ('' = sem título)
}

const TODOS: Perfil[] = ['administradora', 'gestor', 'manutencao'];
const GESTAO: Perfil[] = ['administradora', 'gestor'];

export const MODULOS: Modulo[] = [
  { rota: '/', nome: 'Visão geral', icone: LayoutDashboard, cor: '#226CCA', corEscura: '#5aa8ff', perfis: TODOS, fase: 1, grupo: '' },
  { rota: '/veiculo-360', nome: 'Veículo 360', icone: Gauge, cor: '#3d8bf0', perfis: GESTAO, fase: 3, grupo: '' },
  { rota: '/veiculos', nome: 'Veículos', icone: Truck, cor: '#1E3A8A', corEscura: '#7cb4ff', perfis: TODOS, fase: 1, grupo: 'Operação' },
  { rota: '/motoristas', nome: 'Motoristas', icone: IdCard, cor: '#0D9488', perfis: GESTAO, fase: 1, grupo: 'Operação' },
  { rota: '/checklists', nome: 'Checklists semanais', icone: ClipboardCheck, cor: '#16A34A', perfis: TODOS, fase: 3, grupo: 'Operação' },
  { rota: '/manutencoes', nome: 'Manutenções', icone: Wrench, cor: '#DC2626', perfis: TODOS, fase: 2, grupo: 'Manutenção' },
  { rota: '/troca-de-oleo', nome: 'Troca de óleo', icone: Droplet, cor: '#D97706', perfis: TODOS, fase: 2, grupo: 'Manutenção' },
  { rota: '/pneus', nome: 'Pneus', icone: CircleDot, cor: '#475569', corEscura: '#a9bcd8', perfis: TODOS, fase: 2, grupo: 'Manutenção' },
  { rota: '/abastecimentos', nome: 'Abastecimentos', icone: Fuel, cor: '#EA580C', perfis: GESTAO, fase: 2, grupo: 'Custos' },
  { rota: '/outras-despesas', nome: 'Outras despesas', icone: Receipt, cor: '#0F766E', corEscura: '#2dd4bf', perfis: GESTAO, fase: 2, grupo: 'Custos' },
  { rota: '/seguros', nome: 'Seguros', icone: ShieldCheck, cor: '#7C3AED', perfis: GESTAO, fase: 4, grupo: 'Custos' },
  { rota: '/despesas', nome: 'Controle de despesas', icone: Wallet, cor: '#0EA5E9', perfis: GESTAO, fase: 5, grupo: 'Gestão' },
  { rota: '/relatorios', nome: 'Relatórios', icone: FileBarChart, cor: '#0284C7', perfis: TODOS, fase: 5, grupo: 'Gestão' },
  { rota: '/configuracoes', nome: 'Usuários e configurações', icone: Settings, cor: '#64748B', corEscura: '#a9bcd8', perfis: ['administradora'], fase: 1, grupo: 'Gestão' },
];
