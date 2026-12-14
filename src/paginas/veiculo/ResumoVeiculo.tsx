// Ficha do veículo: quilometragem centralizada (todas as leituras de todos os módulos) e resumo da Fase 2.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Gauge, Plus, Ban } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { formatarData, formatarKm, formatarMoeda, hojeBrasilia } from '../../lib/formatos';
import { gravarRegistro } from '../../lib/gravar';
import { CATEGORIAS_MANUTENCAO, ORIGENS_LEITURA, STATUS_MANUTENCAO, type CorSinal } from '../../lib/rotulos';
import { Aviso, Botao, Campo, Carregando, Modal, Selo, Sinaleiro } from '../../componentes/ui';
import { CampoMotivo, Indicador, SemRegistros } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';

interface Leitura {
  id: string; data: string; km: number; origem: string; reinicio: boolean; observacoes: string | null; versao: number;
  km_anterior: number | null; alerta: string | null;
}
const MANUAIS = ['administrativa', 'inicio_mes', 'fim_mes'];
const TEXTO_OLEO: Record<CorSinal, string> = { verde: 'Em dia', amarelo: 'Próxima da troca', vermelho: 'Vencida', cinza: 'Sem troca registrada' };

export function ResumoVeiculo({ veiculoId, kmAtual, aoMudarKm }: { veiculoId: string; kmAtual: number; aoMudarKm: () => void }) {
  const { pode } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const notificar = useNotificar();
  const [leituras, setLeituras] = useState<Leitura[] | null>(null);
  const [todas, setTodas] = useState(false);
  const [oleo, setOleo] = useState<{ sinaleiro: CorSinal; proxima_km: number | null; proxima_data: string | null } | null>(null);
  const [manut, setManut] = useState<{ id: string; numero: number; categoria: string; status: string; data_identificacao: string }[]>([]);
  const [gastos, setGastos] = useState<{ ano: number; mes: number } | null>(null);
  const [lancando, setLancando] = useState(false);
  const [cancelando, setCancelando] = useState<Leitura | null>(null);

  const carregar = useCallback(async () => {
    const l = await supabase.from('vw_leituras_km').select('id, data, km, origem, reinicio, observacoes, versao, km_anterior, alerta')
      .eq('veiculo_id', veiculoId).order('data', { ascending: false }).order('km', { ascending: false }).limit(500);
    setLeituras((l.data ?? []) as Leitura[]);
    const o = await supabase.from('vw_oleo_situacao').select('sinaleiro, proxima_km, proxima_data').eq('veiculo_id', veiculoId).maybeSingle();
    setOleo(o.data as typeof oleo);
    const m = await supabase.from('manutencoes').select('id, numero, categoria, status, data_identificacao').eq('veiculo_id', veiculoId)
      .in('status', ['pendente', 'em_analise', 'programada', 'em_manutencao']).order('numero', { ascending: false });
    setManut(m.data ?? []);
    if (gestao) {
      const hoje = hojeBrasilia();
      const d = await supabase.from('vw_despesas').select('data, valor').eq('veiculo_id', veiculoId).gte('data', `${hoje.slice(0, 4)}-01-01`).lte('data', hoje).range(0, 9999);
      const lista = d.data ?? [];
      setGastos({ ano: lista.reduce((t, x) => t + Number(x.valor), 0),
        mes: lista.filter((x) => x.data.slice(0, 7) === hoje.slice(0, 7)).reduce((t, x) => t + Number(x.valor), 0) });
    }
  }, [veiculoId, gestao]);
  useEffect(() => { carregar(); }, [carregar]);

  const inconsistentes = (leituras ?? []).filter((l) => l.alerta).length;
  const exibidas = todas ? leituras ?? [] : (leituras ?? []).slice(0, 10);

  return (
    <>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador titulo="Troca de óleo" valor={oleo ? <Sinaleiro cor={oleo.sinaleiro} texto={TEXTO_OLEO[oleo.sinaleiro]} /> : '—'}
          dica={oleo?.proxima_km != null ? `Próxima: ${formatarKm(oleo.proxima_km)}${oleo.proxima_data ? ` ou ${formatarData(oleo.proxima_data)}` : ''}` : undefined} />
        <Indicador titulo="Manutenções em aberto" valor={manut.length} dica={manut.slice(0, 2).map((m) => `Nº ${m.numero} ${CATEGORIAS_MANUTENCAO[m.categoria]} (${STATUS_MANUTENCAO[m.status]})`).join(' · ') || undefined} />
        {gastos && <Indicador titulo="Despesas no mês" valor={formatarMoeda(gastos.mes)} />}
        {gastos && <Indicador titulo="Despesas no ano" valor={formatarMoeda(gastos.ano)} dica="Combustível, óleo, pneus, manutenção e outras" />}
      </div>

      <section className="cartao mt-5 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800"><Gauge className="h-4 w-4 text-nuzda-600" />Quilometragem (todas as leituras)</h2>
          {gestao && <Botao variante="secundario" className="px-3 py-1" icone={<Plus className="h-4 w-4" />} onClick={() => setLancando(true)}>Lançar leitura</Botao>}
        </div>
        <p className="mb-3 text-sm text-slate-600">Abastecimentos, trocas de óleo, pneus, manutenções e leituras administrativas alimentam esta lista.
          O km atual do veículo só sobe automaticamente; para reduzir, use “Ajustar km”.</p>
        {inconsistentes > 0 && <div className="mb-3"><Aviso tipo="alerta">{inconsistentes} leitura(s) inconsistente(s). Confira e corrija no módulo de origem.</Aviso></div>}
        {!leituras ? <Carregando /> : (
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Data</th><th className="text-right">Km</th><th className="text-right">Rodou</th><th>Origem</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {leituras.length === 0 && <SemRegistros colunas={6} texto="Nenhuma leitura registrada." />}
                {exibidas.map((l) => (
                  <tr key={l.id}>
                    <td>{formatarData(l.data)}</td>
                    <td className="text-right font-medium">{formatarKm(l.km)}</td>
                    <td className="text-right text-slate-500">{l.km_anterior != null && l.km >= l.km_anterior ? `+${formatarKm(l.km - l.km_anterior)}` : '—'}</td>
                    <td>{ORIGENS_LEITURA[l.origem]}{l.reinicio && <> <Selo cor="azul">Novo hodômetro</Selo></>}{l.observacoes && <div className="text-xs text-slate-500">{l.observacoes}</div>}</td>
                    <td>{l.alerta ? <Selo cor="amarelo">{l.alerta}</Selo> : <Selo cor="verde">OK</Selo>}</td>
                    <td className="text-right">{gestao && MANUAIS.includes(l.origem) &&
                      <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar leitura" onClick={() => setCancelando(l)}><Ban className="h-4 w-4" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {leituras.length > 10 && <button className="mt-2 text-sm font-medium text-nuzda-700 hover:underline" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar só as 10 últimas' : `Mostrar todas (${leituras.length})`}</button>}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">Lançamentos detalhados: <Link className="text-nuzda-700 hover:underline" to="/manutencoes">manutenções</Link>, <Link className="text-nuzda-700 hover:underline" to="/troca-de-oleo">troca de óleo</Link>, <Link className="text-nuzda-700 hover:underline" to="/pneus">pneus</Link>{gestao && <>, <Link className="text-nuzda-700 hover:underline" to="/abastecimentos">abastecimentos</Link></>}.</p>
      </section>

      {lancando && <LancarLeitura veiculoId={veiculoId} kmAtual={kmAtual} aoFechar={() => setLancando(false)}
        aoSalvar={() => { setLancando(false); carregar(); aoMudarKm(); }} />}
      {cancelando && <CancelarLeitura l={cancelando} aoFechar={() => setCancelando(null)}
        aoSalvar={() => { setCancelando(null); notificar('sucesso', 'Leitura cancelada.'); carregar(); }} />}
    </>
  );
}

function LancarLeitura({ veiculoId, kmAtual, aoFechar, aoSalvar }: { veiculoId: string; kmAtual: number; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [f, setF] = useState({ data: hojeBrasilia(), km: '', origem: 'administrativa', observacoes: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!f.km) { setErro('Informe a quilometragem.'); return; }
    if (f.data > hojeBrasilia()) { setErro('A data não pode ser futura.'); return; }
    if (Number(f.km) < kmAtual && !window.confirm(`A leitura é menor que o km atual (${formatarKm(kmAtual)}). Ela será registrada e marcada como inconsistente; o km atual não diminui. Continuar?`)) return;
    setSalvando(true);
    const r = await gravarRegistro('leituras_km', null, { veiculo_id: veiculoId, data: f.data, km: Number(f.km), origem: f.origem, observacoes: f.observacoes.trim() || null });
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    notificar('sucesso', 'Leitura registrada.');
    aoSalvar();
  }
  return (
    <Modal titulo="Lançar leitura de hodômetro" aberto aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Tipo de leitura">
          <select className="campo" value={f.origem} onChange={(e) => setF({ ...f, origem: e.target.value })}>
            {MANUAIS.map((o) => <option key={o} value={o}>{ORIGENS_LEITURA[o]}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Data" obrigatorio><input type="date" className="campo" max={hojeBrasilia()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Quilometragem" obrigatorio ajuda={`Atual: ${formatarKm(kmAtual)}`}>
          <input className="campo" inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        <Campo rotulo="Observações"><input className="campo" maxLength={500} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Campo>
      </div>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>Salvar leitura</Botao>
      </div>
    </Modal>
  );
}

function CancelarLeitura({ l, aoFechar, aoSalvar }: { l: Leitura; aoFechar: () => void; aoSalvar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const r = await gravarRegistro('leituras_km', l, { cancelado: true }, motivo);
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    aoSalvar();
  }
  return (
    <Modal titulo={`Cancelar leitura de ${formatarKm(l.km)}`} aberto aoFechar={aoFechar}>
      <div className="space-y-4">
        <Aviso tipo="alerta">A leitura não é apagada: fica cancelada no histórico. O km atual do veículo não muda; se precisar reduzir, use “Ajustar km”.</Aviso>
        <CampoMotivo rotulo="Motivo do cancelamento" valor={motivo} aoMudar={setMotivo} erro={erro} />
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao variante="perigo" carregando={salvando} onClick={confirmar}>Cancelar leitura</Botao>
        </div>
      </div>
    </Modal>
  );
}
