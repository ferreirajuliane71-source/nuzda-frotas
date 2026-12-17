import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Fuel, Pencil, Plus, RefreshCw, Ban, Wrench, Smartphone } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { mensagemErro } from '../../lib/erros';
import { formatarData, formatarDecimal, formatarKm, formatarLitros, formatarMoeda, hojeBrasilia, lerDecimal, decimalParaCampo } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { mesAtual, useMotoristasOpcoes, useVeiculosOpcoes, type OpcaoVeiculo } from '../../lib/opcoes';
import { CATEGORIAS_MANUTENCAO, COMBUSTIVEIS, PRIORIDADES, STATUS_DIVERGENCIA, TIPOS_DIVERGENCIA, TEXTO_SINAL, type CorSinal } from '../../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao, Selo, Sinaleiro } from '../../componentes/ui';
import { Abas, CampoMotivo, Exportar, ModalCancelar, FiltroPeriodo, Indicador, SelecaoMotorista, SelecaoVeiculo, SemRegistros } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';
import { BotaoComprovante } from '../../componentes/comprovante';
import { enviarComprovantePainel } from '../../lib/fotos';

export interface Abastecimento {
  id: string; veiculo_id: string; motorista_id: string | null; data: string; km: number; combustivel: string;
  litros: number; valor_litro: number; valor_total: number; posto: string | null; tanque_cheio: boolean;
  observacoes: string | null; origem: 'painel' | 'link_motorista'; cancelado: boolean; versao: number; criado_em: string;
  comprovante: string | null;
  veiculos?: { placa: string }; motoristas?: { nome_completo: string } | null;
}

interface Intervalo {
  veiculo_id: string; abastecimento_fim_id: string; data_inicio: string; data_fim: string; km_inicio: number; km_fim: number;
  distancia_km: number; litros: number; valor: number; abastecimentos: number; media_esperada_kml: number | null;
  media_realizada_kml: number | null; litros_esperados: number | null; litros_excedentes: number | null;
  excedente_pct: number | null; custo_excedente: number | null; economia: number | null; preco_medio_litro: number | null;
  tolerancia_pct: number | null; sinaleiro: CorSinal; motivo_sem_calculo: string | null;
}

type Aba = 'lancamentos' | 'consumo' | 'divergencias' | 'link';
const POR_PAGINA = 50;

export function Abastecimentos() {
  const [params] = useSearchParams();
  const inicial = params.get('aba');
  const [aba, setAba] = useState<Aba>(inicial === 'consumo' || inicial === 'divergencias' || inicial === 'link' ? inicial : 'lancamentos');
  return (
    <>
      <CabecalhoPagina titulo="Abastecimentos" subtitulo="Lançamentos, consumo tanque cheio a tanque cheio e divergências"
        icone={<Fuel className="h-5 w-5" />} cor="#EA580C" />
      <Abas<Aba> atual={aba} aoMudar={setAba} abas={[['lancamentos', 'Lançamentos'], ['consumo', 'Consumo'],
        ['divergencias', 'Divergências de Combustível'], ['link', 'Link do motorista']]} />
      {aba === 'lancamentos' && <Lancamentos />}
      {aba === 'consumo' && <Consumo />}
      {aba === 'divergencias' && <Divergencias />}
      {aba === 'link' && <LinkMotorista />}
    </>
  );
}

// ---------------------------------------------------------------------------
function Lancamentos() {
  const veiculos = useVeiculosOpcoes();
  const motoristas = useMotoristasOpcoes();
  const [filtro, setFiltro] = useState({ ...mesAtual(), veiculo: '', motorista: '', posto: '', cancelados: false });
  const [lista, setLista] = useState<Abastecimento[] | null>(null);
  const [intervalos, setIntervalos] = useState<Intervalo[]>([]);
  const [kmPeriodo, setKmPeriodo] = useState<{ km: number | null; inconsistencias: number } | null>(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState<Abastecimento | 'novo' | null>(null);
  const [cancelando, setCancelando] = useState<Abastecimento | null>(null);

  const carregar = useCallback(async () => {
    setErro('');
    let q = supabase.from('abastecimentos').select('*, veiculos(placa), motoristas(nome_completo)')
      .gte('data', filtro.de).lte('data', filtro.ate).order('data', { ascending: false }).order('km', { ascending: false });
    if (!filtro.cancelados) q = q.eq('cancelado', false);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.motorista) q = q.eq('motorista_id', filtro.motorista);
    if (filtro.posto.trim()) q = q.ilike('posto', `%${filtro.posto.trim().replace(/[%_]/g, '')}%`);
    const { data, error } = await q.range(0, 4999);
    if (error) { setErro(mensagemErro(error)); return; }
    setLista(data as Abastecimento[]);
    let qi = supabase.from('vw_consumo_intervalos').select('*').gte('data_fim', filtro.de).lte('data_fim', filtro.ate);
    if (filtro.veiculo) qi = qi.eq('veiculo_id', filtro.veiculo);
    const i = await qi;
    setIntervalos((i.data ?? []) as Intervalo[]);
    if (filtro.veiculo) {
      const k = await supabase.rpc('km_percorrido', { p_veiculo_id: filtro.veiculo, p_inicio: filtro.de, p_fim: filtro.ate });
      setKmPeriodo(k.data?.[0] ?? null);
    } else setKmPeriodo(null);
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  const validos = (lista ?? []).filter((a) => !a.cancelado);
  const litros = validos.reduce((s, a) => s + Number(a.litros), 0);
  const gasto = validos.reduce((s, a) => s + Number(a.valor_total), 0);
  const calc = intervalos.filter((i) => i.distancia_km > 0 && i.litros > 0);
  const distCons = calc.reduce((s, i) => s + i.distancia_km, 0);
  const litrosCons = calc.reduce((s, i) => s + Number(i.litros), 0);
  const nomeMot = Object.fromEntries(motoristas.map((m) => [m.id, m.nome_completo]));
  const paginaLista = (lista ?? []).slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  return (
    <>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        <SelecaoMotorista motoristas={motoristas} valor={filtro.motorista} todos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, motorista: v }); }} />
        <Campo rotulo="Posto"><input className="campo" value={filtro.posto} onChange={(e) => setFiltro({ ...filtro, posto: e.target.value })} placeholder="Nome do posto" /></Campo>
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={filtro.cancelados} onChange={(e) => setFiltro({ ...filtro, cancelados: e.target.checked })} />Mostrar cancelados
        </label>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Indicador titulo="Total de litros" valor={formatarLitros(litros)} dica={`${validos.length} abastecimento(s)`} />
        <Indicador titulo="Total gasto" valor={formatarMoeda(gasto)} />
        <Indicador titulo="Preço médio ponderado" valor={litros ? formatarMoeda(gasto / litros) : 'Indisponível'} dica="Total gasto ÷ litros" />
        <Indicador titulo="Consumo médio" valor={litrosCons ? `${formatarDecimal(distCons / litrosCons)} km/l` : 'Indisponível'}
          dica={calc.length ? `${calc.length} intervalo(s) de tanque cheio a tanque cheio` : 'Aguardando dois tanques cheios'} />
        <Indicador titulo="Km percorrida" valor={!filtro.veiculo ? 'Escolha uma placa' : kmPeriodo?.km != null ? formatarKm(kmPeriodo.km) : 'Indisponível'}
          dica={kmPeriodo && kmPeriodo.inconsistencias > 0 ? `Incompleto: ${kmPeriodo.inconsistencias} leitura(s) inconsistente(s)` : 'Pelas leituras de hodômetro do período'} />
        <Indicador titulo="Custo de combustível por km" valor={filtro.veiculo && kmPeriodo?.km ? formatarMoeda(gasto / kmPeriodo.km) : 'Indisponível'}
          dica="Gasto ÷ km percorrida no período" />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Botao icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')} className="nao-imprimir">Novo abastecimento</Botao>
        <Exportar nome={`abastecimentos-${filtro.de}-a-${filtro.ate}`} linhas={validos} colunas={[
          { titulo: 'Data', valor: (a) => formatarData(a.data) }, { titulo: 'Placa', valor: (a) => exibirPlaca(a.veiculos?.placa ?? '') },
          { titulo: 'Motorista', valor: (a) => a.motoristas?.nome_completo ?? nomeMot[a.motorista_id ?? ''] ?? '' },
          { titulo: 'Km', valor: (a) => a.km }, { titulo: 'Combustível', valor: (a) => COMBUSTIVEIS[a.combustivel] },
          { titulo: 'Litros', valor: (a) => Number(a.litros) }, { titulo: 'Valor por litro', valor: (a) => Number(a.valor_litro) },
          { titulo: 'Valor total', valor: (a) => Number(a.valor_total) }, { titulo: 'Posto', valor: (a) => a.posto },
          { titulo: 'Tanque cheio', valor: (a) => (a.tanque_cheio ? 'Sim' : 'Não') },
          { titulo: 'Origem', valor: (a) => (a.origem === 'link_motorista' ? 'Motorista (link)' : 'Painel') },
          { titulo: 'Observações', valor: (a) => a.observacoes },
          { titulo: 'Comprovante', valor: (a) => (a.comprovante ? 'Sim' : 'Não') },
        ]} />
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Placa</th><th>Motorista</th><th className="text-right">Km</th><th className="text-right">Litros</th>
              <th className="text-right">R$/L</th><th className="text-right">Total</th><th>Posto</th><th>Tanque</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={10} />}
              {paginaLista.map((a) => (
                <tr key={a.id} className={a.cancelado ? 'text-slate-400 line-through' : ''}>
                  <td>{formatarData(a.data)}</td>
                  <td className="font-medium">{exibirPlaca(a.veiculos?.placa ?? '')}</td>
                  <td>{a.motoristas?.nome_completo ?? '—'}{a.origem === 'link_motorista' && <> <Selo cor="azul">Enviado pelo motorista</Selo></>}</td>
                  <td className="text-right">{formatarKm(a.km)}</td>
                  <td className="text-right">{formatarDecimal(Number(a.litros), 2)}</td>
                  <td className="text-right">{formatarDecimal(Number(a.valor_litro), 3)}</td>
                  <td className="text-right">{formatarMoeda(Number(a.valor_total))}</td>
                  <td>{a.posto ?? '—'}</td>
                  <td>{a.tanque_cheio ? <Selo cor="verde">Cheio</Selo> : <Selo cor="cinza">Parcial</Selo>}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">
                    {a.comprovante && <BotaoComprovante caminho={a.comprovante} />}
                    {!a.cancelado && <>
                      <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Corrigir" onClick={() => setEditando(a)}><Pencil className="h-4 w-4" /></button>
                      <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Cancelar lançamento" onClick={() => setCancelando(a)}><Ban className="h-4 w-4" /></button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}

      {editando && <FormAbastecimento atual={editando === 'novo' ? null : editando} veiculos={veiculos}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
      {cancelando && <ModalCancelar tabela="abastecimentos" registro={cancelando} titulo="Cancelar abastecimento"
        aoFechar={() => setCancelando(null)} aoSalvar={() => { setCancelando(null); carregar(); }} />}
    </>
  );
}

// ---------------------------------------------------------------------------
function FormAbastecimento({ atual, veiculos, aoFechar, aoSalvar }:
  { atual: Abastecimento | null; veiculos: OpcaoVeiculo[]; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const motoristas = useMotoristasOpcoes();
  const [f, setF] = useState({
    veiculo_id: atual?.veiculo_id ?? '', motorista_id: atual?.motorista_id ?? '', data: atual?.data ?? hojeBrasilia(),
    km: atual ? String(atual.km) : '', combustivel: atual?.combustivel ?? '', litros: decimalParaCampo(atual?.litros),
    valor_litro: decimalParaCampo(atual?.valor_litro), valor_total: decimalParaCampo(atual?.valor_total),
    posto: atual?.posto ?? '', tanque_cheio: atual?.tanque_cheio ?? false, observacoes: atual?.observacoes ?? '', motivo: '',
  });
  const [totalManual, setTotalManual] = useState(!!atual);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const veiculo = veiculos.find((v) => v.id === f.veiculo_id);

  // total = litros × valor por litro (pode ser ajustado ao valor do cupom)
  const litros = lerDecimal(f.litros);
  const preco = lerDecimal(f.valor_litro);
  const calculado = litros && preco ? Math.round(litros * preco * 100) / 100 : null;
  useEffect(() => {
    if (!totalManual && calculado != null) setF((x) => ({ ...x, valor_total: decimalParaCampo(calculado) }));
  }, [calculado, totalManual]);

  function escolherVeiculo(id: string) {
    const v = veiculos.find((x) => x.id === id);
    const comb = v && COMBUSTIVEIS[v.combustivel] ? v.combustivel : 'outro';
    setF({ ...f, veiculo_id: id, combustivel: f.combustivel || comb });
  }

  async function salvar() {
    const e: Record<string, string> = {};
    const km = Number(f.km);
    const total = lerDecimal(f.valor_total);
    if (!f.veiculo_id) e.veiculo_id = 'Escolha a placa.';
    if (!f.data) e.data = 'Informe a data.';
    else if (f.data > hojeBrasilia()) e.data = 'A data não pode ser futura.';
    if (!f.km || !Number.isInteger(km) || km < 0) e.km = 'Informe a quilometragem (número inteiro).';
    if (!f.combustivel) e.combustivel = 'Escolha o combustível.';
    if (litros == null || Number.isNaN(litros) || litros <= 0) e.litros = 'Informe os litros (maior que zero).';
    if (preco == null || Number.isNaN(preco) || preco <= 0) e.valor_litro = 'Informe o valor por litro (maior que zero).';
    if (total == null || Number.isNaN(total) || total <= 0) e.valor_total = 'Informe o valor total (maior que zero).';
    if (atual && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da correção (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;

    const avisos: string[] = [];
    if (veiculo && km < veiculo.km_atual && !atual) avisos.push(`A quilometragem é menor que a atual do veículo (${formatarKm(veiculo.km_atual)}).`);
    if (veiculo?.capacidade_tanque_l && litros! > veiculo.capacidade_tanque_l) avisos.push(`Os litros passam da capacidade dos tanques (${formatarLitros(veiculo.capacidade_tanque_l)}).`);
    if (!atual) {
      const dup = await supabase.from('abastecimentos').select('id', { count: 'exact', head: true })
        .eq('veiculo_id', f.veiculo_id).eq('data', f.data).eq('litros', litros!).eq('cancelado', false);
      if ((dup.count ?? 0) > 0) avisos.push('Já existe um abastecimento desta placa, nesta data, com a mesma quantidade de litros (possível duplicidade).');
    }
    if (avisos.length && !window.confirm(`Confira antes de salvar:\n\n• ${avisos.join('\n• ')}\n\nSalvar mesmo assim? O sistema vai sinalizar para análise.`)) return;

    const dados = {
      veiculo_id: f.veiculo_id, motorista_id: f.motorista_id || null, data: f.data, km, combustivel: f.combustivel,
      litros, valor_litro: preco, valor_total: total, posto: f.posto.trim() || null, tanque_cheio: f.tanque_cheio,
      observacoes: f.observacoes.trim() || null,
    };
    setSalvando(true);
    let comprovante: string | undefined;
    if (arquivo) {
      try { comprovante = await enviarComprovantePainel(arquivo); } catch (err) {
        setSalvando(false); notificar('erro', (err as Error).message); return;
      }
    }
    if (comprovante) Object.assign(dados, { comprovante });
    const r = atual
      ? await supabase.from('abastecimentos').update({ ...dados, motivo_alteracao: f.motivo.trim() }).eq('id', atual.id).eq('versao', atual.versao).select('id')
      : await supabase.from('abastecimentos').insert(dados).select('id');
    setSalvando(false);
    if (r.error) { notificar('erro', mensagemErro(r.error)); return; }
    if (!r.data?.length) { notificar('erro', 'Este lançamento foi alterado por outra pessoa. Recarregue a página e tente de novo.'); return; }
    notificar('sucesso', atual ? 'Abastecimento corrigido.' : 'Abastecimento registrado.');
    aoSalvar();
  }

  return (
    <Modal titulo={atual ? 'Corrigir abastecimento' : 'Novo abastecimento'} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelecaoVeiculo veiculos={veiculos} valor={f.veiculo_id} aoMudar={escolherVeiculo} obrigatorio />
        <SelecaoMotorista motoristas={motoristas} valor={f.motorista_id} aoMudar={(v) => setF({ ...f, motorista_id: v })} />
        {erros.veiculo_id && <p className="-mt-3 text-xs text-red-600 sm:col-span-2" role="alert">{erros.veiculo_id}</p>}
        <Campo rotulo="Data" obrigatorio erro={erros.data}>
          <input type="date" className="campo" max={hojeBrasilia()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Quilometragem" obrigatorio erro={erros.km} ajuda={veiculo ? `Atual do veículo: ${formatarKm(veiculo.km_atual)}` : undefined}>
          <input className="campo" inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, '') })} />
        </Campo>
        <Campo rotulo="Combustível" obrigatorio erro={erros.combustivel}>
          <select className="campo" value={f.combustivel} onChange={(e) => setF({ ...f, combustivel: e.target.value })}>
            <option value="">Selecione</option>
            {Object.entries(COMBUSTIVEIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Litros" obrigatorio erro={erros.litros}>
          <input className="campo" inputMode="decimal" value={f.litros} onChange={(e) => setF({ ...f, litros: e.target.value })} placeholder="0,00" />
        </Campo>
        <Campo rotulo="Valor por litro (R$)" obrigatorio erro={erros.valor_litro}>
          <input className="campo" inputMode="decimal" value={f.valor_litro} onChange={(e) => setF({ ...f, valor_litro: e.target.value })} placeholder="0,000" />
        </Campo>
        <Campo rotulo="Valor total (R$)" obrigatorio erro={erros.valor_total}
          ajuda={calculado != null ? `Litros × valor por litro = ${formatarMoeda(calculado)}. Ajuste se o cupom for diferente.` : 'Calculado automaticamente.'}>
          <input className="campo" inputMode="decimal" value={f.valor_total} onChange={(e) => { setTotalManual(true); setF({ ...f, valor_total: e.target.value }); }} />
        </Campo>
        <Campo rotulo="Posto ou fornecedor">
          <input className="campo" maxLength={120} value={f.posto} onChange={(e) => setF({ ...f, posto: e.target.value })} />
        </Campo>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4" checked={f.tanque_cheio} onChange={(e) => setF({ ...f, tanque_cheio: e.target.checked })} />
          Encheu o tanque (tanque cheio)
        </label>
        <Campo rotulo="Observações" className="sm:col-span-2">
          <textarea className="campo" rows={2} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </Campo>
        {atual?.origem === 'link_motorista' && atual.comprovante
          ? <p className="text-sm text-slate-600 sm:col-span-2">Comprovante enviado pelo motorista (não pode ser trocado nem removido).</p>
          : <Campo rotulo={atual?.comprovante ? 'Trocar comprovante' : 'Comprovante (foto ou PDF)'} className="sm:col-span-2"
              ajuda={arquivo ? arquivo.name : atual?.comprovante ? 'Já tem comprovante. Escolha outro arquivo só se quiser trocar.' : 'Opcional no painel. Pode ser anexado depois, pela correção.'}>
              <input type="file" className="campo" accept="image/*,application/pdf" aria-label="Comprovante"
                onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
            </Campo>}
        {atual && <div className="sm:col-span-2"><CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar correção' : 'Salvar abastecimento'}</Botao>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
function Consumo() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ de: `${hojeBrasilia().slice(0, 4)}-01-01`, ate: hojeBrasilia(), veiculo: '' });
  const [lista, setLista] = useState<Intervalo[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let q = supabase.from('vw_consumo_intervalos').select('*').gte('data_fim', filtro.de).lte('data_fim', filtro.ate)
      .order('data_fim', { ascending: false });
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    q.then(({ data, error }) => { if (error) setErro(mensagemErro(error)); else setLista(data as Intervalo[]); });
  }, [filtro]);
  const placa = useMemo(() => Object.fromEntries(veiculos.map((v) => [v.id, exibirPlaca(v.placa)])), [veiculos]);

  return (
    <>
      <div className="mb-4"><Aviso>O consumo é calculado de um <b>tanque cheio</b> até o próximo, somando os abastecimentos parciais do meio.
        Lançamentos isolados não viram média. Cinza = dados insuficientes; verde = dentro do esperado; amarelo = acima, mas dentro da tolerância; vermelho = acima da tolerância.</Aviso></div>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-3">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => setFiltro({ ...filtro, de, ate })} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => setFiltro({ ...filtro, veiculo: v })} />
      </div>
      <div className="mb-3 flex justify-end">
        <Exportar nome="consumo-intervalos" linhas={lista ?? []} colunas={[
          { titulo: 'Placa', valor: (i) => placa[i.veiculo_id] }, { titulo: 'De', valor: (i) => formatarData(i.data_inicio) },
          { titulo: 'Até', valor: (i) => formatarData(i.data_fim) }, { titulo: 'Km inicial', valor: (i) => i.km_inicio },
          { titulo: 'Km final', valor: (i) => i.km_fim }, { titulo: 'Distância (km)', valor: (i) => i.distancia_km },
          { titulo: 'Litros', valor: (i) => Number(i.litros) }, { titulo: 'Média esperada', valor: (i) => i.media_esperada_kml },
          { titulo: 'Média realizada', valor: (i) => i.media_realizada_kml }, { titulo: 'Litros esperados', valor: (i) => i.litros_esperados },
          { titulo: 'Litros excedentes', valor: (i) => i.litros_excedentes }, { titulo: '% excedente', valor: (i) => i.excedente_pct },
          { titulo: 'Custo excedente (R$)', valor: (i) => i.custo_excedente }, { titulo: 'Economia (R$)', valor: (i) => i.economia },
          { titulo: 'Sinaleiro', valor: (i) => TEXTO_SINAL[i.sinaleiro] },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Sinaleiro</th><th>Placa</th><th>Intervalo</th><th className="text-right">Distância</th><th className="text-right">Litros</th>
              <th className="text-right">Esperada</th><th className="text-right">Realizada</th><th className="text-right">Excedente</th><th className="text-right">Custo excedente / economia</th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={9} texto="Nenhum intervalo completo no período. São necessários dois abastecimentos com tanque cheio." />}
              {lista.map((i) => (
                <tr key={i.abastecimento_fim_id}>
                  <td><Sinaleiro cor={i.sinaleiro} texto={i.motivo_sem_calculo ?? TEXTO_SINAL[i.sinaleiro]} /></td>
                  <td className="font-medium">{placa[i.veiculo_id]}</td>
                  <td className="whitespace-nowrap">{formatarData(i.data_inicio)} a {formatarData(i.data_fim)}<div className="text-xs text-slate-500">{formatarKm(i.km_inicio)} → {formatarKm(i.km_fim)} · {i.abastecimentos} abastec.</div></td>
                  <td className="text-right">{formatarKm(i.distancia_km)}</td>
                  <td className="text-right">{formatarLitros(Number(i.litros))}</td>
                  <td className="text-right">{i.media_esperada_kml ? `${formatarDecimal(i.media_esperada_kml)} km/l` : '—'}</td>
                  <td className="text-right font-medium">{i.media_realizada_kml ? `${formatarDecimal(i.media_realizada_kml)} km/l` : '—'}</td>
                  <td className="text-right">{i.excedente_pct != null && i.excedente_pct > 0 ? `${formatarDecimal(i.excedente_pct, 1)}% (${formatarLitros(i.litros_excedentes)})` : '—'}</td>
                  <td className="text-right">{i.custo_excedente ? <span className="text-red-700">{formatarMoeda(i.custo_excedente)}</span>
                    : i.economia ? <span className="text-green-700">Economia {formatarMoeda(i.economia)}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
interface Divergencia {
  id: string; tipo: string; veiculo_id: string; abastecimento_id: string; motorista_id: string | null; data_inicio: string | null;
  data_fim: string; km_anterior: number | null; km_atual: number | null; distancia_km: number | null; litros: number | null;
  media_esperada_kml: number | null; media_realizada_kml: number | null; litros_esperados: number | null; litros_excedentes: number | null;
  excedente_pct: number | null; custo_excedente: number | null; detalhe: string; status: string; observacoes: string | null;
  condicao_ativa: boolean; manutencao_id: string | null; versao: number;
  veiculos?: { placa: string }; motoristas?: { nome_completo: string } | null; manutencoes?: { numero: number } | null;
}

function Divergencias() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ status: 'abertas', veiculo: '' });
  const [lista, setLista] = useState<Divergencia[] | null>(null);
  const [erro, setErro] = useState('');
  const [analisando, setAnalisando] = useState<Divergencia | null>(null);
  const carregar = useCallback(async () => {
    let q = supabase.from('divergencias_combustivel')
      .select('*, veiculos(placa), motoristas(nome_completo), manutencoes(numero)').order('data_fim', { ascending: false }).limit(1000);
    if (filtro.status === 'abertas') q = q.in('status', ['aguardando_analise', 'em_investigacao']);
    else if (filtro.status) q = q.eq('status', filtro.status);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    const { data, error } = await q;
    if (error) setErro(mensagemErro(error)); else setLista(data as Divergencia[]);
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);
  const cor = (s: string) => (s === 'aguardando_analise' ? 'vermelho' : s === 'em_investigacao' ? 'amarelo' : s === 'corrigido' ? 'azul' : 'verde') as 'vermelho';

  return (
    <>
      <div className="mb-4"><Aviso tipo="alerta">Divergências são <b>alertas para investigação</b>, não prova de irregularidade do motorista.
        Considere abastecimentos parciais, tanques adicionais, refrigeração, marcha lenta e diferenças de carga.</Aviso></div>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-3">
        <Campo rotulo="Status">
          <select className="campo" value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}>
            <option value="abertas">Abertas (aguardando ou em investigação)</option>
            <option value="">Todas</option>
            {Object.entries(STATUS_DIVERGENCIA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => setFiltro({ ...filtro, veiculo: v })} />
        <div className="flex items-end justify-end"><Exportar nome="divergencias-combustivel" linhas={lista ?? []} colunas={[
          { titulo: 'Data', valor: (d) => (d.data_inicio ? `${formatarData(d.data_inicio)} a ` : '') + formatarData(d.data_fim) },
          { titulo: 'Placa', valor: (d) => exibirPlaca(d.veiculos?.placa ?? '') }, { titulo: 'Motorista', valor: (d) => d.motoristas?.nome_completo },
          { titulo: 'Km anterior', valor: (d) => d.km_anterior }, { titulo: 'Km atual', valor: (d) => d.km_atual },
          { titulo: 'Distância', valor: (d) => d.distancia_km }, { titulo: 'Litros', valor: (d) => d.litros },
          { titulo: 'Média esperada', valor: (d) => d.media_esperada_kml }, { titulo: 'Média realizada', valor: (d) => d.media_realizada_kml },
          { titulo: 'Litros esperados', valor: (d) => d.litros_esperados }, { titulo: 'Litros excedentes', valor: (d) => d.litros_excedentes },
          { titulo: '% divergência', valor: (d) => d.excedente_pct }, { titulo: 'Custo excedente', valor: (d) => d.custo_excedente },
          { titulo: 'Tipo', valor: (d) => TIPOS_DIVERGENCIA[d.tipo] }, { titulo: 'Detalhe', valor: (d) => d.detalhe },
          { titulo: 'Status', valor: (d) => STATUS_DIVERGENCIA[d.status] }, { titulo: 'Observações', valor: (d) => d.observacoes },
        ]} /></div>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Data / intervalo</th><th>Placa</th><th>Motorista</th><th>Tipo</th><th className="text-right">Km ant. → atual</th>
              <th className="text-right">Litros</th><th className="text-right">Esperada / realizada</th><th className="text-right">Excedente</th>
              <th className="text-right">Custo excedente</th><th>Status</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={11} texto="Nenhuma divergência com este filtro." />}
              {lista.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap">{d.data_inicio ? <>{formatarData(d.data_inicio)} a<br /></> : null}{formatarData(d.data_fim)}</td>
                  <td className="font-medium">{exibirPlaca(d.veiculos?.placa ?? '')}</td>
                  <td>{d.motoristas?.nome_completo ?? '—'}</td>
                  <td><div className="font-medium">{TIPOS_DIVERGENCIA[d.tipo]}</div><div className="max-w-xs text-xs text-slate-500">{d.detalhe}</div></td>
                  <td className="text-right whitespace-nowrap">{d.km_anterior != null ? formatarKm(d.km_anterior) : '—'} → {d.km_atual != null ? formatarKm(d.km_atual) : '—'}
                    {d.distancia_km != null && <div className="text-xs text-slate-500">{formatarKm(d.distancia_km)}</div>}</td>
                  <td className="text-right">{d.litros != null ? formatarLitros(Number(d.litros)) : '—'}</td>
                  <td className="text-right whitespace-nowrap">{d.media_esperada_kml ? `${formatarDecimal(d.media_esperada_kml)} / ${formatarDecimal(d.media_realizada_kml)} km/l` : '—'}</td>
                  <td className="text-right">{d.excedente_pct != null ? `${formatarDecimal(d.excedente_pct, 1)}%` : '—'}
                    {d.litros_excedentes != null && <div className="text-xs text-slate-500">{formatarLitros(d.litros_excedentes)}</div>}</td>
                  <td className="text-right">{d.custo_excedente ? formatarMoeda(d.custo_excedente) : '—'}</td>
                  <td><Selo cor={cor(d.status)}>{STATUS_DIVERGENCIA[d.status]}</Selo>
                    {d.manutencoes && <div className="mt-1 text-xs text-slate-500">Manutenção nº {d.manutencoes.numero}</div>}</td>
                  <td className="nao-imprimir"><Botao variante="secundario" className="px-3 py-1" onClick={() => setAnalisando(d)}>Analisar</Botao></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {analisando && <ModalAnalise d={analisando} aoFechar={() => setAnalisando(null)} aoSalvar={() => { setAnalisando(null); carregar(); }} />}
    </>
  );
}

function ModalAnalise({ d, aoFechar, aoSalvar }: { d: Divergencia; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [status, setStatus] = useState(d.status);
  const [obs, setObs] = useState(d.observacoes ?? '');
  const [salvando, setSalvando] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [m, setM] = useState({ categoria: 'motor', prioridade: 'media', descricao: `Investigar: ${TIPOS_DIVERGENCIA[d.tipo]}. ${d.detalhe}` });

  async function salvar() {
    setSalvando(true);
    const { error } = await supabase.rpc('analisar_divergencia', { p_id: d.id, p_status: status, p_observacoes: obs, p_versao: d.versao });
    setSalvando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    notificar('sucesso', 'Análise registrada.');
    aoSalvar();
  }
  async function abrirManutencao() {
    setSalvando(true);
    const { data, error } = await supabase.rpc('manutencao_da_divergencia', { p_divergencia_id: d.id, p_categoria: m.categoria,
      p_descricao: m.descricao, p_prioridade: m.prioridade, p_versao: d.versao });
    setSalvando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    notificar('sucesso', `Manutenção nº ${(data as { numero: number }).numero} aberta e vinculada à divergência.`);
    aoSalvar();
  }

  return (
    <Modal titulo={`Analisar: ${TIPOS_DIVERGENCIA[d.tipo]}`} aberto aoFechar={aoFechar} largura="max-w-xl">
      <div className="space-y-4">
        <Aviso>{d.detalhe}{!d.condicao_ativa && ' (o lançamento foi corrigido e a condição não existe mais)'}</Aviso>
        <Campo rotulo="Status da análise">
          <select className="campo" value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(STATUS_DIVERGENCIA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Justificativa / observações" ajuda="Obrigatória para Justificado e Encerrado.">
          <textarea className="campo" rows={3} maxLength={2000} value={obs} onChange={(e) => setObs(e.target.value)} />
        </Campo>
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
          <Botao carregando={salvando} onClick={salvar}>Salvar análise</Botao>
        </div>
        {!d.manutencao_id && (
          <div className="rounded-xl border border-slate-200 p-4">
            {!abrindo ? (
              <Botao variante="secundario" icone={<Wrench className="h-4 w-4" />} onClick={() => setAbrindo(true)}>Precisa de investigação mecânica? Abrir manutenção</Botao>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Categoria"><select className="campo" value={m.categoria} onChange={(e) => setM({ ...m, categoria: e.target.value })}>
                    {Object.entries(CATEGORIAS_MANUTENCAO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
                  <Campo rotulo="Prioridade"><select className="campo" value={m.prioridade} onChange={(e) => setM({ ...m, prioridade: e.target.value })}>
                    {Object.entries(PRIORIDADES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
                </div>
                <Campo rotulo="O que verificar"><textarea className="campo" rows={2} value={m.descricao} onChange={(e) => setM({ ...m, descricao: e.target.value })} /></Campo>
                <div className="flex justify-end"><Botao icone={<Wrench className="h-4 w-4" />} carregando={salvando} onClick={abrirManutencao}>Abrir manutenção vinculada</Botao></div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
function LinkMotorista() {
  const notificar = useNotificar();
  const { pode } = useAuth();
  const [codigo, setCodigo] = useState<string | null>(null);
  const [trocando, setTrocando] = useState(false);
  useEffect(() => {
    supabase.from('link_motorista').select('codigo').maybeSingle().then(({ data }) => setCodigo(data?.codigo ?? null));
  }, []);
  const url = codigo ? `${window.location.origin}/m/${codigo}` : '';
  async function trocar() {
    if (!window.confirm('Trocar o código desativa o link atual. Os motoristas vão precisar do link novo. Continuar?')) return;
    setTrocando(true);
    const { data, error } = await supabase.rpc('trocar_link_motorista');
    setTrocando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    setCodigo(data as string);
    notificar('sucesso', 'Código trocado. Envie o link novo aos motoristas.');
  }
  if (!pode('administradora', 'gestor')) return <Aviso tipo="erro">Sem permissão.</Aviso>;
  return (
    <div className="cartao max-w-3xl space-y-4 p-5">
      <div className="flex items-center gap-3"><Smartphone className="h-6 w-6 text-nuzda-600" /><h2 className="text-lg font-bold text-slate-900">Link fixo dos motoristas</h2></div>
      <p className="text-sm text-slate-600">O motorista abre este link no celular, sem login, escolhe o nome e a placa e registra o abastecimento.
        Na Fase 3 o checklist semanal entra no mesmo link. Quem tem o link só vê nomes e placas ativas; não vê valores nem histórico.</p>
      {codigo ? (
        <div className="flex flex-wrap items-center gap-2">
          <input className="campo flex-1 font-mono text-xs" readOnly value={url} aria-label="Endereço do link do motorista" onFocus={(e) => e.target.select()} />
          <Botao variante="secundario" icone={<Copy className="h-4 w-4" />} onClick={() => navigator.clipboard.writeText(url).then(() => notificar('sucesso', 'Link copiado.'))}>Copiar</Botao>
        </div>
      ) : <Carregando />}
      <Aviso tipo="alerta">Se o link for parar com alguém de fora da empresa, troque o código. O link antigo deixa de funcionar na hora.</Aviso>
      <Botao variante="perigo" icone={<RefreshCw className="h-4 w-4" />} carregando={trocando} onClick={trocar}>Trocar código do link</Botao>
    </div>
  );
}
