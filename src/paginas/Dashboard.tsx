import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Database } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import type { StatusVeiculo } from '../lib/tipos';
import { Aviso, Carregando } from '../componentes/ui';
import { formatarMoeda } from '../lib/formatos';
import { mesAtual } from '../lib/opcoes';
import { IndicadorCapacidade, type UsoArmazenamento } from './Configuracoes';
import { useTotalAlertas } from './Alertas';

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
  const alertas = useTotalAlertas();
  const [resumo, setResumo] = useState<{ oleo: number; manut: number; divergencias: number | null; gasto: number | null; combustivel: number | null } | null>(null);

  useEffect(() => {
    (async () => {
      const v = await supabase.from('veiculos').select('status');
      if (v.error) { setErro(mensagemErro(v.error)); return; }
      setStatus((v.data ?? []).map((x) => x.status as StatusVeiculo));
      if (gestao) {
        const m = await supabase.from('motoristas').select('id', { count: 'exact', head: true }).eq('ativo', true);
        setMotoristas(m.count ?? 0);
      }
      const { de, ate } = mesAtual();
      const [o, mt] = await Promise.all([
        supabase.from('vw_oleo_situacao').select('veiculo_id', { count: 'exact', head: true }).in('sinaleiro', ['vermelho', 'amarelo']),
        supabase.from('manutencoes').select('id', { count: 'exact', head: true }).in('status', ['pendente', 'em_analise', 'programada', 'em_manutencao']),
      ]);
      let divergencias: number | null = null, gasto: number | null = null, combustivel: number | null = null;
      if (gestao) {
        const [d, g] = await Promise.all([
          supabase.from('divergencias_combustivel').select('id', { count: 'exact', head: true }).eq('status', 'aguardando_analise'),
          supabase.from('vw_despesas').select('categoria, valor').gte('data', de).lte('data', ate).range(0, 9999),
        ]);
        divergencias = d.count ?? 0;
        gasto = (g.data ?? []).reduce((t, x) => t + Number(x.valor), 0);
        combustivel = (g.data ?? []).filter((x) => x.categoria === 'combustivel').reduce((t, x) => t + Number(x.valor), 0);
      }
      setResumo({ oleo: o.count ?? 0, manut: mt.count ?? 0, divergencias, gasto, combustivel });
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
              <Card titulo="Alertas e pendências" valor={alertas} dica="CNH, óleo, manutenção, combustível e km" link="/alertas" />
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-lg font-bold text-slate-900">Manutenção e custos</h2>
            {resumo ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Card titulo="Troca de óleo vencida ou próxima" valor={resumo.oleo} dica="Pelo km atual e pela data" link="/troca-de-oleo" />
                <Card titulo="Manutenções em aberto" valor={resumo.manut} dica="Pendentes, programadas ou na oficina" link="/manutencoes" />
                {resumo.divergencias != null && <Card titulo="Divergências de combustível" valor={resumo.divergencias} dica="Aguardando análise" link="/abastecimentos?aba=divergencias" />}
                {resumo.gasto != null && <Card titulo="Despesas do mês" valor={formatarMoeda(resumo.gasto)} dica={`Combustível: ${formatarMoeda(resumo.combustivel)}`} link="/abastecimentos" />}
              </div>
            ) : <Carregando />}
            <p className="mt-3 text-xs text-slate-500">Indicadores gerenciais completos (custo por km, rankings e gráficos) chegam na Fase 5.</p>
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
