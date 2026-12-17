// Módulo Seguros: painel com indicadores e central de vencimentos, lista de apólices e seguro por veículo.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Plus, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { formatarData, formatarMoeda } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { COBERTURAS, ORDEM_COBERTURAS, STATUS_APOLICE, TEXTO_SINAL_SEGURO, TIPOS_SEGURO, type SinalSeguro } from '../../lib/seguros';
import { Aviso, Botao, CabecalhoPagina, Carregando, Selo, Sinaleiro } from '../../componentes/ui';
import { Abas, Exportar, SemRegistros } from '../../componentes/lancamentos';
import { Kpi, Painel } from '../../componentes/painel';
import { FormApolice } from './FormApolice';

type Aba = 'painel' | 'apolices' | 'veiculos';
export interface SituacaoApolice {
  id: string; numero: string; tipo: string; seguradora: string; corretora: string | null; vigencia_inicio: string; vigencia_fim: string;
  premio_total: number; valor_segurado: number | null; status: string; dias_restantes: number; veiculos: number; arquivos_pendentes: number;
  total_pago: number; propostas_em_analise: number; sinaleiro: SinalSeguro; observacao_situacao: string | null;
}
export interface SeguroVeiculo {
  veiculo_id: string; placa: string; marca: string; modelo: string; apolice_id: string | null; numero: string | null; seguradora: string | null;
  vigencia_fim: string | null; dias_restantes: number | null; sinaleiro: string; valor_segurado: number | null; franquia_casco: number | null;
}
interface Media { cobertura: string; quantidade: number; media: number; menor: number; maior: number }

const corSinal = (s: string): 'verde' | 'amarelo' | 'laranja' | 'vermelho' | 'cinza' => (s === 'sem_seguro' ? 'vermelho' : s as SinalSeguro);
export function textoSituacao(a: Pick<SituacaoApolice, 'status' | 'sinaleiro' | 'dias_restantes' | 'observacao_situacao'>): string {
  if (a.status !== 'vigente') return STATUS_APOLICE[a.status];
  if (a.observacao_situacao) return a.observacao_situacao;
  return a.dias_restantes > 0 ? `Faltam ${a.dias_restantes} dia(s)` : TEXTO_SINAL_SEGURO[a.sinaleiro];
}

export function Seguros() {
  const [params, setParams] = useSearchParams();
  const aba = (['painel', 'apolices', 'veiculos'].includes(params.get('aba') ?? '') ? params.get('aba') : 'painel') as Aba;
  const navegar = useNavigate();
  const [apolices, setApolices] = useState<SituacaoApolice[] | null>(null);
  const [veiculos, setVeiculos] = useState<SeguroVeiculo[]>([]);
  const [medias, setMedias] = useState<Media[]>([]);
  const [erro, setErro] = useState('');
  const [nova, setNova] = useState(false);

  const carregar = useCallback(async () => {
    const [a, v, m] = await Promise.all([
      supabase.from('vw_apolices_situacao').select('*').order('vigencia_fim', { ascending: true }),
      supabase.from('vw_veiculos_seguro').select('*').order('placa'),
      supabase.from('vw_franquias_medias').select('*'),
    ]);
    const falha = [a, v, m].find((r) => r.error);
    if (falha?.error) { setErro(mensagemErro(falha.error)); return; }
    setApolices((a.data ?? []) as SituacaoApolice[]); setVeiculos((v.data ?? []) as SeguroVeiculo[]);
    setMedias(((m.data ?? []) as Media[]).sort((x, y) => ORDEM_COBERTURAS.indexOf(x.cobertura) - ORDEM_COBERTURAS.indexOf(y.cobertura)));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <>
      <CabecalhoPagina titulo="Seguros" subtitulo="Apólices, coberturas, franquias, vencimentos e renovação" icone={<ShieldCheck className="h-5 w-5" />} cor="#7C3AED"
        acoes={<Botao icone={<Plus className="h-4 w-4" />} onClick={() => setNova(true)}>Nova apólice</Botao>} />
      <Abas<Aba> atual={aba} aoMudar={(x) => setParams({ aba: x }, { replace: true })}
        abas={[['painel', 'Painel e vencimentos'], ['apolices', 'Apólices'], ['veiculos', 'Seguro por veículo']]} />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!apolices && !erro && <Carregando />}
      {apolices && aba === 'painel' && <PainelSeguros apolices={apolices} veiculos={veiculos} medias={medias} />}
      {apolices && aba === 'apolices' && <ListaApolices apolices={apolices} />}
      {apolices && aba === 'veiculos' && <SeguroPorVeiculo veiculos={veiculos} />}
      {nova && <FormApolice atual={null} aoFechar={() => setNova(false)} aoSalvar={(id) => { setNova(false); navegar(`/seguros/${id}`); }} />}
    </>
  );
}

function PainelSeguros({ apolices, veiculos, medias }: { apolices: SituacaoApolice[]; veiculos: SeguroVeiculo[]; medias: Media[] }) {
  const vigentes = apolices.filter((a) => a.status === 'vigente');
  const emVigor = vigentes.filter((a) => a.dias_restantes >= 0 && a.observacao_situacao !== 'Vigência ainda não começou');
  const proximas = vigentes.filter((a) => a.sinaleiro === 'amarelo' || a.sinaleiro === 'laranja');
  const vencidas = vigentes.filter((a) => a.sinaleiro === 'vermelho');
  const pendentes = vigentes.filter((a) => a.sinaleiro === 'cinza');
  const segurados = veiculos.filter((v) => v.apolice_id);
  const semSeguro = veiculos.filter((v) => !v.apolice_id);
  const casco = medias.find((m) => m.cobertura === 'casco');
  const totalSegurado = segurados.reduce((t, v) => t + Number(v.valor_segurado ?? 0), 0);
  const central = [...vigentes].sort((a, b) => a.dias_restantes - b.dias_restantes);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Apólices vigentes" valor={emVigor.length} dica={pendentes.length ? `${pendentes.length} aguardando conferência do PDF` : 'Com vigência em curso'} />
        <Kpi titulo="Veículos segurados" valor={segurados.length} dica={`${semSeguro.length} sem seguro vigente registrado`} cor={semSeguro.length ? 'vermelho' : 'verde'} />
        <Kpi titulo="Próximas do vencimento" valor={proximas.length} dica="Amarelo (até 30 dias) e laranja (até 15)" cor={proximas.length ? 'amarelo' : 'verde'} />
        <Kpi titulo="Vencidas ou vencendo hoje" valor={vencidas.length} cor={vencidas.length ? 'vermelho' : 'verde'} dica={vencidas.length ? 'Renove ou registre a nova apólice' : 'Nenhuma'} />
        <Kpi titulo="Prêmios das vigentes" valor={formatarMoeda(vigentes.reduce((t, a) => t + Number(a.premio_total), 0))}
          dica={`Pago: ${formatarMoeda(vigentes.reduce((t, a) => t + Number(a.total_pago), 0))}`} />
        <Kpi titulo="Valor segurado (veículos)" valor={formatarMoeda(totalSegurado)} dica="Soma do valor segurado de cada veículo" />
        <Kpi titulo="Média da franquia de casco" valor={casco ? formatarMoeda(casco.media) : '—'} dica={casco ? `${casco.quantidade} veículo(s) com casco contratado` : 'Lance as franquias nas coberturas'} />
        <Kpi titulo="Propostas em análise" valor={vigentes.reduce((t, a) => t + a.propostas_em_analise, 0)} dica="Para comparar na renovação" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Painel titulo="Central de vencimentos" descricao="Calculada na hora pelas datas das apólices (antecedência em Configurações)">
          {central.length === 0 ? <p className="text-sm text-slate-500">Nenhuma apólice vigente cadastrada.</p> : (
            <ul className="space-y-1.5">
              {central.map((a) => (
                <li key={a.id}>
                  <Link to={`/seguros/${a.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-painel-2 px-3 py-2 text-sm hover:border-nuzda-500">
                    <Sinaleiro cor={a.sinaleiro} texto="" />
                    <span className="min-w-0 flex-1"><b className="text-slate-900">{a.seguradora}</b> <span className="text-slate-500">apólice {a.numero} · {a.veiculos} veículo(s)</span></span>
                    <span className="text-slate-700">vence {formatarData(a.vigencia_fim)}</span>
                    <b className="text-slate-900">{textoSituacao(a)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {semSeguro.length > 0 && (
            <div className="mt-4">
              <h4 className="mb-1.5 text-xs font-bold tracking-wide text-slate-500 uppercase">Veículos sem seguro vigente registrado</h4>
              <div className="flex flex-wrap gap-1.5">{semSeguro.map((v) => <Selo key={v.veiculo_id} cor="vermelho">{exibirPlaca(v.placa)}</Selo>)}</div>
            </div>
          )}
        </Painel>
        <Painel titulo="Média das franquias" descricao="Só coberturas iguais entram na mesma média (casco com casco, vidros com vidros)">
          {medias.length === 0 ? <p className="text-sm text-slate-500">Nenhuma franquia lançada nas apólices vigentes.</p> : (
            <table className="tabela">
              <thead><tr><th>Cobertura</th><th className="text-right">Veículos</th><th className="text-right">Média</th><th className="text-right">Menor / maior</th></tr></thead>
              <tbody>{medias.map((m) => (
                <tr key={m.cobertura}><td>{COBERTURAS[m.cobertura]}</td><td className="text-right">{m.quantidade}</td><td className="text-right font-semibold whitespace-nowrap">{formatarMoeda(m.media)}</td>
                  <td className="text-right text-xs whitespace-nowrap">{formatarMoeda(m.menor)} / {formatarMoeda(m.maior)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Painel>
      </div>
    </div>
  );
}

function ListaApolices({ apolices }: { apolices: SituacaoApolice[] }) {
  const [status, setStatus] = useState('vigente');
  const [tipo, setTipo] = useState('');
  const lista = useMemo(() => apolices.filter((a) => (!status || a.status === status) && (!tipo || a.tipo === tipo)), [apolices, status, tipo]);
  return (
    <>
      <div className="nao-imprimir mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <label className="text-sm text-slate-600">Situação
            <select className="campo mt-1" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todas</option>{Object.entries(STATUS_APOLICE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select></label>
          <label className="text-sm text-slate-600">Tipo
            <select className="campo mt-1" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos</option>{Object.entries(TIPOS_SEGURO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select></label>
        </div>
        <Exportar nome="apolices" linhas={lista} colunas={[
          { titulo: 'Número', valor: (a) => a.numero }, { titulo: 'Seguradora', valor: (a) => a.seguradora }, { titulo: 'Corretora', valor: (a) => a.corretora },
          { titulo: 'Tipo', valor: (a) => TIPOS_SEGURO[a.tipo] }, { titulo: 'Início', valor: (a) => formatarData(a.vigencia_inicio) },
          { titulo: 'Término', valor: (a) => formatarData(a.vigencia_fim) }, { titulo: 'Veículos', valor: (a) => a.veiculos },
          { titulo: 'Prêmio total (R$)', valor: (a) => Number(a.premio_total) }, { titulo: 'Pago (R$)', valor: (a) => Number(a.total_pago) },
          { titulo: 'Valor segurado (R$)', valor: (a) => a.valor_segurado }, { titulo: 'Situação', valor: (a) => textoSituacao(a) },
        ]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Apólice</th><th>Seguradora</th><th>Tipo</th><th>Vigência</th><th className="text-right">Veículos</th><th className="text-right">Prêmio</th><th className="text-right">Pago</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.length === 0 && <SemRegistros colunas={8} texto="Nenhuma apólice encontrada." />}
            {lista.map((a) => (
              <tr key={a.id}>
                <td><Link to={`/seguros/${a.id}`} className="font-semibold text-nuzda-700 hover:underline">{a.numero}</Link></td>
                <td>{a.seguradora}{a.corretora && <span className="block text-xs text-slate-500">{a.corretora}</span>}</td>
                <td>{TIPOS_SEGURO[a.tipo]}</td>
                <td className="whitespace-nowrap">{formatarData(a.vigencia_inicio)} a {formatarData(a.vigencia_fim)}</td>
                <td className="text-right">{a.veiculos}</td>
                <td className="text-right">{formatarMoeda(a.premio_total)}</td>
                <td className="text-right">{formatarMoeda(a.total_pago)}</td>
                <td>{a.status === 'vigente' ? <Sinaleiro cor={a.sinaleiro} texto={textoSituacao(a)} /> : <Selo>{STATUS_APOLICE[a.status]}</Selo>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SeguroPorVeiculo({ veiculos }: { veiculos: SeguroVeiculo[] }) {
  const texto = (v: SeguroVeiculo) => v.sinaleiro === 'sem_seguro' ? TEXTO_SINAL_SEGURO.sem_seguro
    : v.dias_restantes != null && v.dias_restantes > 0 && v.sinaleiro !== 'cinza' ? `Faltam ${v.dias_restantes} dia(s)` : TEXTO_SINAL_SEGURO[v.sinaleiro];
  return (
    <>
      <div className="nao-imprimir mb-3 flex justify-end">
        <Exportar nome="seguro-por-veiculo" linhas={veiculos} colunas={[
          { titulo: 'Placa', valor: (v) => exibirPlaca(v.placa) }, { titulo: 'Veículo', valor: (v) => `${v.marca} ${v.modelo}` },
          { titulo: 'Seguradora', valor: (v) => v.seguradora }, { titulo: 'Apólice', valor: (v) => v.numero },
          { titulo: 'Término', valor: (v) => formatarData(v.vigencia_fim) }, { titulo: 'Valor segurado (R$)', valor: (v) => v.valor_segurado },
          { titulo: 'Franquia casco (R$)', valor: (v) => v.franquia_casco }, { titulo: 'Situação', valor: texto },
        ]} />
      </div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Placa</th><th>Veículo</th><th>Seguradora / apólice</th><th>Término</th><th className="text-right">Valor segurado</th><th className="text-right">Franquia casco</th><th>Situação</th></tr></thead>
          <tbody>
            {veiculos.length === 0 && <SemRegistros colunas={7} texto="Nenhum veículo ativo." />}
            {veiculos.map((v) => (
              <tr key={v.veiculo_id}>
                <td className="font-semibold text-slate-900">{exibirPlaca(v.placa)}</td>
                <td>{v.marca} {v.modelo}</td>
                <td>{v.apolice_id ? <Link to={`/seguros/${v.apolice_id}`} className="text-nuzda-700 hover:underline">{v.seguradora} · {v.numero}</Link> : '—'}</td>
                <td>{formatarData(v.vigencia_fim)}</td>
                <td className="text-right">{v.valor_segurado != null ? formatarMoeda(v.valor_segurado) : '—'}</td>
                <td className="text-right">{v.franquia_casco != null ? formatarMoeda(v.franquia_casco) : '—'}</td>
                <td><Sinaleiro cor={corSinal(v.sinaleiro)} texto={texto(v)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
