import { createBrowserRouter, RouterProvider, Navigate, Outlet } from 'react-router';
import { ProvedorAuth, useAuth } from './lib/auth';
import { MODULOS } from './lib/modulos';
import type { Perfil } from './lib/tipos';
import { ProvedorNotificacoes } from './componentes/notificacoes';
import { Layout } from './componentes/Layout';
import { Aviso, Botao, Carregando } from './componentes/ui';
import { Login } from './paginas/Login';
import { Dashboard } from './paginas/Dashboard';
import { Veiculos } from './paginas/Veiculos';
import { VeiculoForm } from './paginas/VeiculoForm';
import { VeiculoDetalhe } from './paginas/VeiculoDetalhe';
import { Motoristas } from './paginas/Motoristas';
import { Configuracoes } from './paginas/Configuracoes';
import { Alertas } from './paginas/Alertas';
import { EmBreve } from './paginas/EmBreve';
import { Motorista } from './paginas/Motorista';
import { Abastecimentos } from './paginas/despesas/Abastecimentos';
import { OutrasDespesas } from './paginas/despesas/OutrasDespesas';
import { TrocaOleo } from './paginas/manutencao/TrocaOleo';
import { Pneus } from './paginas/manutencao/Pneus';
import { Manutencoes } from './paginas/manutencao/Manutencoes';
import { Checklists } from './paginas/Checklists';
import { Veiculo360 } from './paginas/Veiculo360';
import { Seguros } from './paginas/seguros/Seguros';
import { ApoliceDetalhe } from './paginas/seguros/ApoliceDetalhe';
import { Comparacao } from './paginas/seguros/Comparacao';
import { ControleDespesas } from './paginas/despesas/ControleDespesas';
import { Relatorios } from './paginas/Relatorios';

function Protegido() {
  const { carregando, sessao, usuario, semPerfil, sair } = useAuth();
  if (carregando) return <Carregando texto="Abrindo o NUZDA FROTAS…" />;
  if (!sessao) return <Login />;
  if (semPerfil || !usuario) {
    return (
      <div className="mx-auto mt-20 max-w-md space-y-4 p-4">
        <Aviso tipo="alerta">Seu login está sem acesso ao NUZDA FROTAS ou foi desativado. Fale com a administradora do sistema.</Aviso>
        <Botao variante="secundario" onClick={sair}>Sair</Botao>
      </div>
    );
  }
  return <Outlet />;
}

/** Bloqueia a página para quem não tem o perfil (o banco também bloqueia os dados) */
function SoPara({ perfis }: { perfis: Perfil[] }) {
  const { pode } = useAuth();
  return pode(...perfis) ? <Outlet /> : <Aviso tipo="erro">Você não tem permissão para acessar esta página.</Aviso>;
}

const GESTAO: Perfil[] = ['administradora', 'gestor'];
const emBreve = MODULOS.filter((m) => m.fase > 5);
const MANUTENCAO: Perfil[] = ['administradora', 'gestor', 'manutencao'];

const router = createBrowserRouter([
  // link fixo do motorista: público, sem login (o banco confere o código)
  { path: 'm/:codigo', element: <Motorista /> },
  {
    element: <Protegido />,
    children: [{
      element: <Layout />,
      children: [
        { index: true, element: <Dashboard /> },
        { path: 'alertas', element: <Alertas /> },
        { path: 'veiculos', element: <Veiculos /> },
        { path: 'veiculos/:id', element: <VeiculoDetalhe /> },
        { element: <SoPara perfis={GESTAO} />, children: [
          { path: 'veiculos/novo', element: <VeiculoForm /> },
          { path: 'veiculos/:id/editar', element: <VeiculoForm /> },
          { path: 'motoristas', element: <Motoristas /> },
          { path: 'abastecimentos', element: <Abastecimentos /> },
          { path: 'outras-despesas', element: <OutrasDespesas /> },
          { path: 'veiculo-360', element: <Veiculo360 /> },
          { path: 'seguros', element: <Seguros /> },
          { path: 'seguros/:id', element: <ApoliceDetalhe /> },
          { path: 'seguros/:id/propostas/:pid', element: <Comparacao /> },
          { path: 'despesas', element: <ControleDespesas /> },
        ] },
        { element: <SoPara perfis={MANUTENCAO} />, children: [
          { path: 'manutencoes', element: <Manutencoes /> },
          { path: 'troca-de-oleo', element: <TrocaOleo /> },
          { path: 'pneus', element: <Pneus /> },
          { path: 'checklists', element: <Checklists /> },
        ] },
        { element: <SoPara perfis={MANUTENCAO} />, children: [{ path: 'relatorios', element: <Relatorios /> }] },
        { element: <SoPara perfis={['administradora']} />, children: [{ path: 'configuracoes', element: <Configuracoes /> }] },
        ...emBreve.map((m) => ({ element: <SoPara perfis={m.perfis} />, children: [{ path: m.rota.slice(1), element: <EmBreve modulo={m} /> }] })),
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    }],
  },
]);

export function App() {
  return (
    <ProvedorNotificacoes>
      <ProvedorAuth>
        <RouterProvider router={router} />
      </ProvedorAuth>
    </ProvedorNotificacoes>
  );
}
