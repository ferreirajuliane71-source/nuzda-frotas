import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import type { StatusVeiculo } from '../lib/tipos';
import { Aviso, Carregando } from '../componentes/ui';
import { IndicadorCapacidade, type UsoArmazenamento } from './Configuracoes';
import { useAlertasCnh } from './Alertas';

function Card({ titulo, valor, dica, link }: { titulo: string; valor: ReactNode; dica?: string; link?: string }) {
  const conteudo = (
    <div className="cartao h-full p-4 transition hover:border-nuzda-200 hover:shadow-md">
      <div className="text-sm text-slate-600">{titulo}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{valor}</div>
      {dica && <div className="mt-1 text-xs text-slate-500">{dica}</div>}
    </div>
  );
  return link ? <Link to={link} className="block h-full">{conteudo}</Link> : conteudo;
}

export function Dashboard() {
  const { pode, suporte, usuario } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [status, setStatus] = useState<StatusVeiculo[] | null>(null);
  const [motoristas, setMotoristas] = useState<number | null>(null);
  const [uso, setUso] = useState<UsoArmazenamento | null>(null);
  const [erro, setErro] = useState('');
  const alertasCnh = useAlertasCnh();

  useEffect(() => {
    (async () => {
      const v = await supabase.from('veiculos').select('status');
      if (v.error) { setErro(mensagemErro(v.error)); return; }
      setStatus((v.data ?? []).map((x) => x.status as StatusVeiculo));
      if (gestao) {
        const m = await supabase.from('motoristas').select('id', { count: 'exact', head: true }).eq('ativo', true);
        setMotoristas(m.count ?? 0);
      }
      if (suporte) {
        const u = await supabase.rpc('uso_armazenamento');
        if (!u.error && u.data?.[0]) setUso(u.data[0] as UsoArmazenamento);
      }
    })();
  }, [gestao, suporte]);

  const conta = (s?: StatusVeiculo) => (status ?? []).filter((x) => (s ? x === s : true)).length;

  return (
    <>
      <div className="mb-6">
        <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Frigorífico Nuzda</div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">Olá, {usuario?.nome.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-slate-600">Visão geral da frota: veículos, motoristas, alertas e custos.</p>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!status && !erro && <Carregando />}
      {status && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-lg font-bold text-slate-900">Frota</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card titulo="Veículos cadastrados" valor={conta()} dica="Inclui os inativos" link="/veiculos" />
              <Card titulo="Veículos ativos" valor={status.length - conta('inativo')} dica="Em uso pela empresa" link="/veiculos" />
              <Card titulo="Disponíveis" valor={conta('disponivel')} dica="Prontos para rodar" link="/veiculos?status=disponivel" />
              <Card titulo="Em manutenção" valor={conta('em_manutencao')} dica="Parados na oficina" link="/veiculos?status=em_manutencao" />
              <Card titulo="Indisponíveis" valor={conta('indisponivel')} dica="Fora de uso por outro motivo" link="/veiculos?status=indisponivel" />
              {gestao && <Card titulo="Motoristas ativos" valor={motoristas ?? '…'} dica="Cadastrados e liberados" link="/motoristas" />}
              {gestao && <Card titulo="CNHs vencidas ou a vencer" valor={alertasCnh} dica="Veja na central de alertas" link="/alertas" />}
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-lg font-bold text-slate-900">Custos e indicadores</h2>
            <Aviso>Custos, consumo, custo por km, manutenção, checklists e seguros aparecem aqui conforme cada módulo for entregue (Fases 2 a 5). Até lá, nenhum valor é exibido como zero.</Aviso>
          </section>
          {uso && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900"><Database className="h-5 w-5 text-slate-500" />Capacidade do plano</h2>
              <div className="grid gap-4 md:grid-cols-2">
                <IndicadorCapacidade titulo="Banco de dados" usado={uso.banco_bytes} limite={uso.banco_limite_bytes} />
                <IndicadorCapacidade titulo="Arquivos (fotos e PDFs)" usado={uso.arquivos_bytes} limite={uso.arquivos_limite_bytes} />
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
