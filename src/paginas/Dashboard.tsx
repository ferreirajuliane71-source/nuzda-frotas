import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LayoutDashboard, Truck, CheckCircle2, Wrench, Ban, IdCard, AlertTriangle, Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import type { StatusVeiculo } from '../lib/tipos';
import { Aviso, CabecalhoPagina, Carregando } from '../componentes/ui';
import { IndicadorCapacidade, type UsoArmazenamento } from './Configuracoes';
import { useAlertasCnh } from './Alertas';

function Card({ titulo, valor, icone, cor, link }: { titulo: string; valor: ReactNode; icone: ReactNode; cor: string; link?: string }) {
  const conteudo = (
    <div className="cartao flex items-center gap-4 p-4 transition hover:shadow-md">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" style={{ background: `${cor}1a`, color: cor }}>{icone}</span>
      <div className="min-w-0">
        <div className="text-2xl font-bold text-slate-900">{valor}</div>
        <div className="truncate text-sm text-slate-500">{titulo}</div>
      </div>
    </div>
  );
  return link ? <Link to={link}>{conteudo}</Link> : conteudo;
}

export function Dashboard() {
  const { pode, suporte } = useAuth();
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
      <CabecalhoPagina titulo="Dashboard" subtitulo="Visão geral da frota" icone={<LayoutDashboard className="h-5 w-5" />} cor="#226CCA" />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!status && !erro && <Carregando />}
      {status && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Frota</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card titulo="Veículos cadastrados" valor={conta()} icone={<Truck />} cor="#1E3A8A" link="/veiculos" />
              <Card titulo="Veículos ativos" valor={status.length - conta('inativo')} icone={<Truck />} cor="#226CCA" link="/veiculos" />
              <Card titulo="Disponíveis" valor={conta('disponivel')} icone={<CheckCircle2 />} cor="#16A34A" link="/veiculos?status=disponivel" />
              <Card titulo="Em manutenção" valor={conta('em_manutencao')} icone={<Wrench />} cor="#D97706" link="/veiculos?status=em_manutencao" />
              <Card titulo="Indisponíveis" valor={conta('indisponivel')} icone={<Ban />} cor="#DC2626" link="/veiculos?status=indisponivel" />
              {gestao && <Card titulo="Motoristas ativos" valor={motoristas ?? '…'} icone={<IdCard />} cor="#0D9488" link="/motoristas" />}
              {gestao && <Card titulo="CNHs vencidas ou a vencer" valor={alertasCnh} icone={<AlertTriangle />} cor="#DC2626" link="/alertas" />}
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Custos e indicadores</h2>
            <Aviso>Custos, consumo, custo por km, manutenção, checklists e seguros aparecem aqui conforme cada módulo for entregue (Fases 2 a 5). Até lá, nenhum valor é exibido como zero.</Aviso>
          </section>
          {uso && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-wide text-slate-500 uppercase"><Database className="h-4 w-4" />Capacidade do plano</h2>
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
