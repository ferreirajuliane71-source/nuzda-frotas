// Checklists semanais: controle da semana, checklists enviados pelo link, pendências e itens.
// Regras e permissões ficam no banco; a tela só repete as validações para dar mensagem amigável.
import { LinkMotorista } from '../componentes/LinkMotorista';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Ban, ChevronLeft, ChevronRight, ClipboardCheck, Eye, FileDown, Pencil, Plus, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { linkArquivo } from '../lib/fotos';
import { formatarData, formatarKm, hojeBrasilia } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { mesAtual, useVeiculosOpcoes } from '../lib/opcoes';
import { ANDAMENTO_CHECKLIST, CATEGORIAS_MANUTENCAO, COR_ANDAMENTO, PRIORIDADES, RESPOSTAS_CHECKLIST, SINAL_CHECKLIST, STATUS_PENDENCIA } from '../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao, Selo, Sinaleiro } from '../componentes/ui';
import { Abas, CampoMotivo, Exportar, FiltroPeriodo, ModalCancelar, SelecaoVeiculo, SemRegistros } from '../componentes/lancamentos';
import { useNotificar } from '../componentes/notificacoes';
import { SelecaoManutencao } from './manutencao/SelecaoManutencao';
import { baixarBlob, gerarPdfChecklist } from '../lib/pdfChecklist';

type Aba = 'semana' | 'checklists' | 'pendencias' | 'itens' | 'link';
const POR_PAGINA = 50;

export function Checklists() {
  const [params] = useSearchParams();
  const inicial = params.get('aba') as Aba | null;
  const { pode } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [aba, setAba] = useState<Aba>(inicial && ['semana', 'checklists', 'pendencias', 'itens', 'link'].includes(inicial) ? inicial : 'semana');
  return (
    <>
      <CabecalhoPagina titulo="Checklists semanais" subtitulo="Controle da semana, checklists enviados pelo link do motorista e pendências"
        icone={<ClipboardCheck className="h-5 w-5" />} cor="#16A34A" />
      <Abas<Aba> atual={aba} aoMudar={setAba} abas={[['semana', 'Controle da semana'], ['checklists', 'Checklists enviados'],
        ['pendencias', 'Pendências'], ['itens', 'Itens do checklist'], ...(gestao ? [['link', 'Link do motorista'] as [Aba, string]] : [])]} />
      {aba === 'semana' && <Semana />}
      {aba === 'checklists' && <Enviados />}
      {aba === 'pendencias' && <Pendencias />}
      {aba === 'itens' && <Itens />}
      {aba === 'link' && gestao && <LinkMotorista />}
    </>
  );
}

function segundaFeira(data: string) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function somarDias(data: string, n: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const corSinal = (s: string) => (s === 'dispensado' ? 'cinza' : s) as 'verde' | 'amarelo' | 'vermelho' | 'cinza';

// ---------------------------------------------------------------------------
interface LinhaSemana {
  veiculo_id: string; placa: string; modelo: string; semana: string; checklists: number; ultimo_checklist_id: string | null;
  ultima_data: string | null; ultimo_motorista: string | null; nao_conformes: number | null; criticos: number | null;
  pendencias_abertas: number; dispensa_id: string | null; justificativa: string | null; sinaleiro: string; andamento: string | null;
}

function Semana() {
  const { pode } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [semana, setSemana] = useState(() => segundaFeira(hojeBrasilia()));
  const [lista, setLista] = useState<LinhaSemana[] | null>(null);
  const [erro, setErro] = useState('');
  const [dispensando, setDispensando] = useState<LinhaSemana | null>(null);
  const [cancelandoDispensa, setCancelandoDispensa] = useState<{ id: string; versao: number } | null>(null);
  const [vendo, setVendo] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setErro('');
    const { data, error } = await supabase.rpc('checklist_semana', { p_semana: semana });
    if (error) setErro(mensagemErro(error)); else setLista(data as LinhaSemana[]);
  }, [semana]);
  useEffect(() => { carregar(); }, [carregar]);
  const atual = segundaFeira(hojeBrasilia());
  const naoFeitos = (lista ?? []).filter((l) => l.sinaleiro === 'cinza').length;

  async function abrirCancelarDispensa(id: string) {
    const { data } = await supabase.from('checklist_dispensas').select('id, versao').eq('id', id).single();
    if (data) setCancelandoDispensa(data as { id: string; versao: number });
  }

  return (
    <>
      <div className="cartao nao-imprimir mb-4 flex flex-wrap items-center gap-3 p-3">
        <Botao variante="secundario" icone={<ChevronLeft className="h-4 w-4" />} onClick={() => setSemana(somarDias(semana, -7))}>Semana anterior</Botao>
        <div className="text-sm font-semibold text-slate-800" aria-live="polite">Semana de {formatarData(semana)} a {formatarData(somarDias(semana, 6))}
          {semana === atual && <span className="ml-2"><Selo cor="azul">Semana atual</Selo></span>}</div>
        <Botao variante="secundario" disabled={semana >= atual} onClick={() => setSemana(somarDias(semana, 7))}>Próxima semana<ChevronRight className="h-4 w-4" /></Botao>
      </div>
      {lista && naoFeitos > 0 && (
        <div className="mb-4"><Aviso tipo="alerta">{naoFeitos} placa(s) sem checklist nesta semana{semana === atual ? ' até agora' : ''}.</Aviso></div>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Situação</th><th>Placa</th><th>Checklists</th><th>Último envio</th><th>Pendências abertas</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={6} texto="Nenhuma placa no controle desta semana. O controle começa na semana do primeiro checklist enviado e vale para placas ativas marcadas como sujeitas a checklist." />}
              {lista.map((l) => (
                <tr key={l.veiculo_id}>
                  <td>{l.andamento
                    ? <><Selo cor={COR_ANDAMENTO[l.andamento]}>{ANDAMENTO_CHECKLIST[l.andamento]}</Selo>
                      <div className="mt-1"><Sinaleiro cor={corSinal(l.sinaleiro)} texto={SINAL_CHECKLIST[l.sinaleiro]} /></div></>
                    : <Sinaleiro cor={corSinal(l.sinaleiro)} texto={SINAL_CHECKLIST[l.sinaleiro]} />}
                    {l.justificativa && <div className="text-xs text-slate-500">{l.justificativa}</div>}</td>
                  <td className="font-medium">{exibirPlaca(l.placa)}<div className="text-xs font-normal text-slate-500">{l.modelo}</div></td>
                  <td>{l.checklists}</td>
                  <td>{l.ultima_data ? <>{formatarData(l.ultima_data)}<div className="text-xs text-slate-500">{l.ultimo_motorista}</div></> : '—'}</td>
                  <td>{l.pendencias_abertas > 0 ? <Selo cor="vermelho">{l.pendencias_abertas}</Selo> : '—'}</td>
                  <td className="nao-imprimir whitespace-nowrap text-right">
                    {l.ultimo_checklist_id && <Botao variante="secundario" icone={<Eye className="h-4 w-4" />} onClick={() => setVendo(l.ultimo_checklist_id)}>Ver</Botao>}
                    {gestao && l.sinaleiro === 'cinza' && <Botao variante="secundario" className="ml-1" onClick={() => setDispensando(l)}>Dispensar</Botao>}
                    {gestao && l.dispensa_id && <Botao variante="secundario" className="ml-1" onClick={() => abrirCancelarDispensa(l.dispensa_id!)}>Cancelar dispensa</Botao>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Toda placa ativa marcada como “sujeita a checklist” precisa de pelo menos um checklist por semana (segunda a domingo, horário de Brasília).
        A cor segue o último checklist da semana. Dispensa exige justificativa e fica no histórico.
        Andamento: <b>Em análise</b> enquanto alguma pendência do checklist aguarda análise; <b>Programado</b> quando já virou manutenção;
        <b>Realizado</b> quando não houve problema ou tudo foi resolvido.</p>
      {dispensando && <ModalDispensa linha={dispensando} aoFechar={() => setDispensando(null)} aoSalvar={() => { setDispensando(null); carregar(); }} />}
      {cancelandoDispensa && <ModalCancelar tabela="checklist_dispensas" registro={cancelandoDispensa} titulo="Cancelar dispensa"
        aoFechar={() => setCancelandoDispensa(null)} aoSalvar={() => { setCancelandoDispensa(null); carregar(); }} />}
      {vendo && <DetalheChecklist id={vendo} aoFechar={() => setVendo(null)} aoMudar={carregar} />}
    </>
  );
}

function ModalDispensa({ linha, aoFechar, aoSalvar }: { linha: LinhaSemana; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (justificativa.trim().length < 5) { setErro('Informe a justificativa (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const { error } = await supabase.from('checklist_dispensas').insert({ veiculo_id: linha.veiculo_id, semana: linha.semana, justificativa: justificativa.trim() });
    setSalvando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    notificar('sucesso', 'Dispensa registrada.');
    aoSalvar();
  }
  return (
    <Modal titulo={`Dispensar checklist · ${exibirPlaca(linha.placa)}`} aberto aoFechar={aoFechar}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Semana de {formatarData(linha.semana)} a {formatarData(somarDias(linha.semana, 6))}.</p>
        <Campo rotulo="Justificativa" obrigatorio erro={erro} ajuda="Ex.: veículo parado na oficina, motorista de férias.">
          <textarea className="campo" rows={3} maxLength={500} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
        </Campo>
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao carregando={salvando} onClick={salvar}>Salvar dispensa</Botao>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
interface Checklist {
  id: string; numero: number; veiculo_id: string; motorista_id: string; data: string; km: number; observacoes: string | null;
  fotos: string[]; nao_conformes: number; criticos: number; cancelado: boolean; versao: number; criado_em: string; andamento: string;
  veiculos?: { placa: string }; motoristas?: { nome_completo: string } | null;
}

function Enviados() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ ...mesAtual(), veiculo: '', situacao: '', andamento: '', cancelados: false });
  const [lista, setLista] = useState<Checklist[] | null>(null);
  const [erro, setErro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [vendo, setVendo] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setErro('');
    let q = supabase.from('checklists').select('*, andamento, veiculos(placa), motoristas(nome_completo)')
      .gte('data', filtro.de).lte('data', filtro.ate).order('data', { ascending: false }).order('numero', { ascending: false });
    if (!filtro.cancelados) q = q.eq('cancelado', false);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    if (filtro.situacao === 'critico') q = q.gt('criticos', 0);
    else if (filtro.situacao === 'nao_conforme') q = q.gt('nao_conformes', 0);
    else if (filtro.situacao === 'ok') q = q.eq('nao_conformes', 0);
    if (filtro.andamento) q = q.eq('andamento', filtro.andamento);
    const { data, error } = await q.range(0, 4999);
    if (error) setErro(mensagemErro(error)); else setLista(data as Checklist[]);
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);
  const paginaLista = (lista ?? []).slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  return (
    <>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <FiltroPeriodo de={filtro.de} ate={filtro.ate} aoMudar={(de, ate) => { setPagina(1); setFiltro({ ...filtro, de, ate }); }} />
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => { setPagina(1); setFiltro({ ...filtro, veiculo: v }); }} />
        <Campo rotulo="Andamento">
          <select className="campo" value={filtro.andamento} onChange={(e) => { setPagina(1); setFiltro({ ...filtro, andamento: e.target.value }); }}>
            <option value="">Todos</option>
            {Object.entries(ANDAMENTO_CHECKLIST).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Resultado">
          <select className="campo" value={filtro.situacao} onChange={(e) => { setPagina(1); setFiltro({ ...filtro, situacao: e.target.value }); }}>
            <option value="">Todas</option><option value="critico">Com item crítico</option>
            <option value="nao_conforme">Com não conforme</option><option value="ok">Sem problemas</option>
          </select>
        </Campo>
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={filtro.cancelados} onChange={(e) => setFiltro({ ...filtro, cancelados: e.target.checked })} />Mostrar cancelados
        </label>
      </div>
      <div className="mb-3 flex justify-end">
        <Exportar nome={`checklists-${filtro.de}-a-${filtro.ate}`} linhas={(lista ?? []).filter((c) => !c.cancelado)} colunas={[
          { titulo: 'Nº', valor: (c) => c.numero }, { titulo: 'Data', valor: (c) => formatarData(c.data) },
          { titulo: 'Placa', valor: (c) => exibirPlaca(c.veiculos?.placa ?? '') }, { titulo: 'Motorista', valor: (c) => c.motoristas?.nome_completo },
          { titulo: 'Km', valor: (c) => c.km }, { titulo: 'Não conformes', valor: (c) => c.nao_conformes },
          { titulo: 'Críticos', valor: (c) => c.criticos }, { titulo: 'Andamento', valor: (c) => ANDAMENTO_CHECKLIST[c.andamento] },
          { titulo: 'Fotos', valor: (c) => c.fotos.length },
          { titulo: 'Observações', valor: (c) => c.observacoes },
        ]} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Data</th><th>Placa</th><th>Motorista</th><th className="text-right">Km</th><th>Resultado</th><th>Andamento</th><th>Fotos</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={9} />}
              {paginaLista.map((c) => (
                <tr key={c.id} className={c.cancelado ? 'text-slate-400 line-through' : ''}>
                  <td>{c.numero}</td>
                  <td>{formatarData(c.data)}</td>
                  <td className="font-medium">{exibirPlaca(c.veiculos?.placa ?? '')}</td>
                  <td>{c.motoristas?.nome_completo ?? '—'}</td>
                  <td className="text-right">{formatarKm(c.km)}</td>
                  <td>{c.criticos > 0 ? <Selo cor="vermelho">{c.criticos} crítico(s)</Selo>
                    : c.nao_conformes > 0 ? <Selo cor="amarelo">{c.nao_conformes} não conforme(s)</Selo> : <Selo cor="verde">Sem problemas</Selo>}</td>
                  <td>{c.cancelado ? '—' : <Selo cor={COR_ANDAMENTO[c.andamento]}>{ANDAMENTO_CHECKLIST[c.andamento]}</Selo>}</td>
                  <td>{c.fotos.length || '—'}</td>
                  <td className="nao-imprimir text-right"><Botao variante="secundario" icone={<Eye className="h-4 w-4" />} onClick={() => setVendo(c.id)}>Ver</Botao></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao pagina={pagina} total={lista.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}
      {vendo && <DetalheChecklist id={vendo} aoFechar={() => setVendo(null)} aoMudar={carregar} />}
    </>
  );
}

interface Resposta {
  item_id: string; ordem: number; grupo: string; item_descricao: string; critico: boolean; resposta: string; descricao: string | null;
  pendencias?: { status: string } | null;
}

function DetalheChecklist({ id, aoFechar, aoMudar }: { id: string; aoFechar: () => void; aoMudar: () => void }) {
  const { pode } = useAuth();
  const [c, setC] = useState<Checklist | null>(null);
  const [respostas, setRespostas] = useState<Resposta[]>([]);
  const [fotos, setFotos] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const notificar = useNotificar();
  useEffect(() => {
    (async () => {
      const [a, b] = await Promise.all([
        supabase.from('checklists').select('*, andamento, veiculos(placa), motoristas(nome_completo)').eq('id', id).single(),
        supabase.from('checklist_respostas').select('item_id, ordem, grupo, item_descricao, critico, resposta, descricao, pendencias(status)')
          .eq('checklist_id', id).order('ordem'),
      ]);
      if (a.error) { setErro(mensagemErro(a.error)); return; }
      setC(a.data as Checklist);
      setRespostas((b.data ?? []) as unknown as Resposta[]);
      try { setFotos(await Promise.all((a.data as Checklist).fotos.map((f) => linkArquivo('checklists', f)))); }
      catch (e) { setErro((e as Error).message); }
    })();
  }, [id]);

  async function exportarPdf() {
    if (!c) return;
    setGerando(true);
    try {
      const blob = await gerarPdfChecklist({
        numero: c.numero, placa: c.veiculos?.placa ?? '', motorista: c.motoristas?.nome_completo ?? '—', data: c.data, km: c.km,
        enviadoEm: new Date(c.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), observacoes: c.observacoes,
        andamento: c.andamento, cancelado: c.cancelado, nao_conformes: c.nao_conformes, criticos: c.criticos,
        respostas: respostas.map((r) => ({ ...r, pendencia: r.pendencias?.status ?? null })), fotos,
      });
      baixarBlob(blob, `checklist-${c.numero}-${c.veiculos?.placa ?? ''}-${c.data}.pdf`);
    } catch (e) {
      notificar('erro', `Não foi possível gerar o PDF: ${(e as Error).message}`);
    } finally {
      setGerando(false);
    }
  }

  return (
    <Modal titulo={c ? `Checklist nº ${c.numero} · ${exibirPlaca(c.veiculos?.placa ?? '')}` : 'Checklist'} aberto aoFechar={aoFechar} largura="max-w-3xl">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!c && !erro && <Carregando />}
      {c && (
        <div className="space-y-4">
          {c.cancelado && <Aviso tipo="alerta">Checklist cancelado. Continua no histórico.</Aviso>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm"><span className="text-slate-500">Andamento</span>
              {c.cancelado ? <Selo>Cancelado</Selo> : <Selo cor={COR_ANDAMENTO[c.andamento]}>{ANDAMENTO_CHECKLIST[c.andamento]}</Selo>}</div>
            <Botao variante="secundario" icone={<FileDown className="h-4 w-4" />} disabled={gerando} onClick={exportarPdf}>
              {gerando ? 'Gerando PDF…' : 'Exportar PDF com fotos'}</Botao>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-4">
            <div><span className="text-slate-500">Data</span><div className="font-medium">{formatarData(c.data)}</div></div>
            <div><span className="text-slate-500">Motorista</span><div className="font-medium">{c.motoristas?.nome_completo}</div></div>
            <div><span className="text-slate-500">Km</span><div className="font-medium">{formatarKm(c.km)}</div></div>
            <div><span className="text-slate-500">Enviado em</span><div className="font-medium">{new Date(c.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div></div>
          </div>
          <table className="tabela">
            <thead><tr><th>Item</th><th>Resposta</th><th>Descrição</th></tr></thead>
            <tbody>
              {respostas.map((r) => (
                <tr key={r.item_id}>
                  <td><span className="text-xs text-slate-500">{r.grupo}</span><div>{r.item_descricao}{r.critico && <span className="ml-1"><Selo cor="vermelho">Crítico</Selo></span>}</div></td>
                  <td>{r.resposta === 'nao_conforme' ? <Selo cor={r.critico ? 'vermelho' : 'amarelo'}>Não conforme</Selo>
                    : r.resposta === 'conforme' ? <Selo cor="verde">Conforme</Selo> : <Selo>{RESPOSTAS_CHECKLIST[r.resposta]}</Selo>}</td>
                  <td>{r.descricao ?? '—'}{r.pendencias && <div className="mt-1 text-xs text-slate-500">Pendência: {STATUS_PENDENCIA[r.pendencias.status]}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {c.observacoes && <div className="text-sm"><span className="text-slate-500">Observações:</span> {c.observacoes}</div>}
          {fotos.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-3">
              {fotos.map((u, n) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Foto ${n + 1} do checklist`} className="h-40 w-full rounded-lg border border-slate-200 object-cover" /></a>)}
            </div>
          )}
          {pode('administradora', 'gestor') && !c.cancelado && (
            <div className="flex justify-end"><Botao variante="perigo" icone={<Ban className="h-4 w-4" />} onClick={() => setCancelando(true)}>Cancelar checklist</Botao></div>
          )}
        </div>
      )}
      {cancelando && c && <ModalCancelar tabela="checklists" registro={c} titulo="Cancelar checklist"
        aoFechar={() => setCancelando(false)} aoSalvar={() => { setCancelando(false); aoMudar(); aoFechar(); }} />}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
interface Pendencia {
  id: string; numero: number; veiculo_id: string; item_id: string; item_descricao: string; critico: boolean; prioridade: string;
  status: string; primeira_ocorrencia: string; ultima_ocorrencia: string; ocorrencias: number; ultima_descricao: string | null;
  manutencao_id: string | null; resolucao: string | null; resolvida_em: string | null; versao: number;
  veiculos?: { placa: string }; manutencoes?: { numero: number; status: string } | null;
}
const ABERTAS = ['aguardando_analise', 'em_analise', 'em_manutencao'];
const corPend = (s: string) => (s === 'aguardando_analise' ? 'vermelho' : s === 'em_analise' ? 'amarelo' : s === 'em_manutencao' ? 'azul' : s === 'resolvida' ? 'verde' : 'cinza') as 'verde';

function Pendencias() {
  const veiculos = useVeiculosOpcoes();
  const [filtro, setFiltro] = useState({ status: 'abertas', veiculo: '' });
  const [lista, setLista] = useState<Pendencia[] | null>(null);
  const [erro, setErro] = useState('');
  const [tratando, setTratando] = useState<Pendencia | null>(null);
  const carregar = useCallback(async () => {
    setErro('');
    let q = supabase.from('pendencias').select('*, veiculos(placa), manutencoes(numero, status)')
      .order('ultima_ocorrencia', { ascending: false }).limit(2000);
    if (filtro.status === 'abertas') q = q.in('status', ABERTAS);
    else if (filtro.status) q = q.eq('status', filtro.status);
    if (filtro.veiculo) q = q.eq('veiculo_id', filtro.veiculo);
    const { data, error } = await q;
    if (error) { setErro(mensagemErro(error)); return; }
    const ordemPrio: Record<string, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };
    setLista((data as Pendencia[]).sort((a, b) => ordemPrio[a.prioridade] - ordemPrio[b.prioridade]));
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <>
      <div className="mb-4"><Aviso>Cada item marcado como <b>Não conforme</b> no checklist vira uma pendência da placa. Se o problema se repetir, soma na mesma pendência.
        Um checklist sem problema <b>não</b> encerra a pendência: ela só é encerrada aqui, com a descrição do que foi feito.</Aviso></div>
      <div className="cartao nao-imprimir mb-4 grid gap-3 p-3 sm:grid-cols-3">
        <Campo rotulo="Status">
          <select className="campo" value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}>
            <option value="abertas">Abertas</option><option value="">Todas</option>
            {Object.entries(STATUS_PENDENCIA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => setFiltro({ ...filtro, veiculo: v })} />
        <div className="flex items-end justify-end"><Exportar nome="pendencias-checklist" linhas={lista ?? []} colunas={[
          { titulo: 'Nº', valor: (p) => p.numero }, { titulo: 'Placa', valor: (p) => exibirPlaca(p.veiculos?.placa ?? '') },
          { titulo: 'Item', valor: (p) => p.item_descricao }, { titulo: 'Crítico', valor: (p) => (p.critico ? 'Sim' : 'Não') },
          { titulo: 'Prioridade', valor: (p) => PRIORIDADES[p.prioridade] }, { titulo: 'Status', valor: (p) => STATUS_PENDENCIA[p.status] },
          { titulo: 'Primeira ocorrência', valor: (p) => formatarData(p.primeira_ocorrencia) },
          { titulo: 'Última ocorrência', valor: (p) => formatarData(p.ultima_ocorrencia) }, { titulo: 'Ocorrências', valor: (p) => p.ocorrencias },
          { titulo: 'Última descrição', valor: (p) => p.ultima_descricao }, { titulo: 'Manutenção', valor: (p) => p.manutencoes?.numero },
          { titulo: 'Resolução', valor: (p) => p.resolucao },
        ]} /></div>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Prioridade</th><th>Placa</th><th>Item</th><th>Ocorrências</th><th>Status</th><th>Manutenção</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {lista.length === 0 && <SemRegistros colunas={7} texto="Nenhuma pendência." />}
              {lista.map((p) => (
                <tr key={p.id}>
                  <td><Selo cor={p.prioridade === 'critica' ? 'vermelho' : p.prioridade === 'alta' ? 'laranja' : p.prioridade === 'media' ? 'amarelo' : 'cinza'}>{PRIORIDADES[p.prioridade]}</Selo></td>
                  <td className="font-medium">{exibirPlaca(p.veiculos?.placa ?? '')}</td>
                  <td>{p.item_descricao}{p.critico && <span className="ml-1"><Selo cor="vermelho">Crítico</Selo></span>}
                    {p.ultima_descricao && <div className="text-xs text-slate-500">“{p.ultima_descricao}”</div>}</td>
                  <td>{p.ocorrencias}x<div className="text-xs text-slate-500">{formatarData(p.primeira_ocorrencia)}{p.ocorrencias > 1 && ` a ${formatarData(p.ultima_ocorrencia)}`}</div></td>
                  <td><Selo cor={corPend(p.status)}>{STATUS_PENDENCIA[p.status]}</Selo></td>
                  <td>{p.manutencoes ? `Nº ${p.manutencoes.numero}` : '—'}</td>
                  <td className="nao-imprimir text-right"><Botao variante="secundario" icone={<Pencil className="h-4 w-4" />} onClick={() => setTratando(p)}>Tratar</Botao></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tratando && <TratarPendencia p={tratando} aoFechar={() => setTratando(null)} aoSalvar={() => { setTratando(null); carregar(); }} />}
    </>
  );
}

function TratarPendencia({ p, aoFechar, aoSalvar }: { p: Pendencia; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const aberta = ABERTAS.includes(p.status);
  const [f, setF] = useState({ status: p.status, prioridade: p.prioridade, manutencao_id: p.manutencao_id ?? '', resolucao: p.resolucao ?? '', motivo: '' });
  const [nova, setNova] = useState({ categoria: 'outros', descricao: '' });
  const [modo, setModo] = useState<'editar' | 'nova_manutencao'>('editar');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const encerrando = f.status === 'resolvida' || f.status === 'descartada';
  const reabrindo = !aberta && ABERTAS.includes(f.status);

  async function salvar() {
    const e: Record<string, string> = {};
    if (encerrando && f.resolucao.trim().length < 5) e.resolucao = 'Descreva o que foi feito (mínimo 5 caracteres).';
    if (f.status === 'em_manutencao' && !f.manutencao_id) e.manutencao_id = 'Vincule uma manutenção ou abra uma nova.';
    if (reabrindo && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo para reabrir (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    const { data, error } = await supabase.from('pendencias').update({
      status: f.status, prioridade: f.prioridade, manutencao_id: f.manutencao_id || null, resolucao: f.resolucao.trim() || null,
      ...(f.motivo.trim() ? { motivo_alteracao: f.motivo.trim() } : {}),
    }).eq('id', p.id).eq('versao', p.versao).select('id');
    setSalvando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    if (!data?.length) { notificar('erro', 'Esta pendência foi alterada por outra pessoa. Recarregue a página e tente de novo.'); return; }
    notificar('sucesso', 'Pendência atualizada.');
    aoSalvar();
  }

  async function abrirManutencao() {
    setSalvando(true);
    const { data, error } = await supabase.rpc('manutencao_da_pendencia', {
      p_pendencia_id: p.id, p_categoria: nova.categoria, p_descricao: nova.descricao.trim() || null, p_prioridade: f.prioridade, p_versao: p.versao,
    });
    setSalvando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    notificar('sucesso', `Manutenção nº ${(data as { numero: number }).numero} aberta e vinculada.`);
    aoSalvar();
  }

  return (
    <Modal titulo={`Pendência nº ${p.numero} · ${exibirPlaca(p.veiculos?.placa ?? '')}`} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="space-y-4">
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <div className="font-semibold">{p.item_descricao}{p.critico && <span className="ml-1"><Selo cor="vermelho">Crítico</Selo></span>}</div>
          <div className="text-slate-600">{p.ocorrencias} ocorrência(s), de {formatarData(p.primeira_ocorrencia)} a {formatarData(p.ultima_ocorrencia)}.</div>
          {p.ultima_descricao && <div className="text-slate-600">Última descrição do motorista: “{p.ultima_descricao}”</div>}
        </div>
        {aberta && !p.manutencao_id && (
          <Abas<'editar' | 'nova_manutencao'> atual={modo} aoMudar={setModo} abas={[['editar', 'Atualizar pendência'], ['nova_manutencao', 'Abrir manutenção']]} />
        )}
        {modo === 'nova_manutencao' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Categoria da manutenção" obrigatorio>
              <select className="campo" value={nova.categoria} onChange={(e) => setNova({ ...nova, categoria: e.target.value })}>
                {Object.entries(CATEGORIAS_MANUTENCAO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Prioridade">
              <select className="campo" value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: e.target.value })}>
                {Object.entries(PRIORIDADES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Descrição do problema" className="sm:col-span-2" ajuda="Se ficar em branco, usa o item e a descrição do motorista.">
              <textarea className="campo" rows={2} maxLength={2000} value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} />
            </Campo>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
              <Botao icone={<Wrench className="h-4 w-4" />} carregando={salvando} onClick={abrirManutencao}>Abrir manutenção vinculada</Botao>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Status" obrigatorio>
              <select className="campo" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {Object.entries(STATUS_PENDENCIA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Prioridade">
              <select className="campo" value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: e.target.value })}>
                {Object.entries(PRIORIDADES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
            </Campo>
            <div className="sm:col-span-2">
              <SelecaoManutencao veiculoId={p.veiculo_id} valor={f.manutencao_id} aoMudar={(v) => setF({ ...f, manutencao_id: v })} />
              {erros.manutencao_id && <span className="mt-1 block text-xs text-red-600" role="alert">{erros.manutencao_id}</span>}
            </div>
            {(encerrando || p.resolucao) && (
              <Campo rotulo="O que foi feito" obrigatorio={encerrando} erro={erros.resolucao} className="sm:col-span-2">
                <textarea className="campo" rows={2} maxLength={1000} value={f.resolucao} onChange={(e) => setF({ ...f, resolucao: e.target.value })} />
              </Campo>
            )}
            {reabrindo && <div className="sm:col-span-2"><CampoMotivo rotulo="Motivo para reabrir" valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
              <Botao carregando={salvando} onClick={salvar}>Salvar</Botao>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
interface Item { id: string; ordem: number; grupo: string; descricao: string; critico: boolean; so_refrigerado: boolean; ativo: boolean; versao: number }

function Itens() {
  const { pode } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [lista, setLista] = useState<Item[] | null>(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<Item | 'novo' | null>(null);
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('checklist_itens').select('*').order('ordem');
    if (error) setErro(mensagemErro(error)); else setLista(data as Item[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const proxima = useMemo(() => Math.min(999, Math.max(0, ...(lista ?? []).map((i) => i.ordem)) + 10), [lista]);
  return (
    <>
      <div className="mb-4"><Aviso>Estes são os itens que o motorista responde no link. Itens “só baú refrigerado” aparecem apenas para placas com baú refrigerado.
        Alterar ou inativar um item não muda os checklists já enviados.</Aviso></div>
      {gestao && <div className="mb-3"><Botao icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')}>Novo item</Botao></div>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Ordem</th><th>Grupo</th><th>Item</th><th>Crítico</th><th>Só baú refrigerado</th><th>Situação</th>{gestao && <th></th>}</tr></thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id} className={i.ativo ? '' : 'text-slate-400'}>
                  <td>{i.ordem}</td><td>{i.grupo}</td><td>{i.descricao}</td>
                  <td>{i.critico ? <Selo cor="vermelho">Sim</Selo> : 'Não'}</td>
                  <td>{i.so_refrigerado ? 'Sim' : 'Não'}</td>
                  <td>{i.ativo ? <Selo cor="verde">Ativo</Selo> : <Selo>Inativo</Selo>}</td>
                  {gestao && <td className="text-right"><button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Editar item" onClick={() => setEditando(i)}><Pencil className="h-4 w-4" /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && <FormItem atual={editando === 'novo' ? null : editando} ordem={proxima}
        aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
    </>
  );
}

function FormItem({ atual, ordem, aoFechar, aoSalvar }: { atual: Item | null; ordem: number; aoFechar: () => void; aoSalvar: () => void }) {
  const notificar = useNotificar();
  const [f, setF] = useState({ ordem: String(atual?.ordem ?? ordem), grupo: atual?.grupo ?? '', descricao: atual?.descricao ?? '',
    critico: atual?.critico ?? false, so_refrigerado: atual?.so_refrigerado ?? false, ativo: atual?.ativo ?? true, motivo: '' });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const e: Record<string, string> = {};
    const n = Number(f.ordem);
    if (!Number.isInteger(n) || n < 1 || n > 999) e.ordem = 'Ordem de 1 a 999.';
    if (f.grupo.trim().length < 2) e.grupo = 'Informe o grupo.';
    if (f.descricao.trim().length < 3) e.descricao = 'Informe o item.';
    if (atual && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da alteração (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    const dados = { ordem: n, grupo: f.grupo.trim(), descricao: f.descricao.trim(), critico: f.critico, so_refrigerado: f.so_refrigerado, ativo: f.ativo };
    setSalvando(true);
    const r = atual
      ? await supabase.from('checklist_itens').update({ ...dados, motivo_alteracao: f.motivo.trim() }).eq('id', atual.id).eq('versao', atual.versao).select('id')
      : await supabase.from('checklist_itens').insert(dados).select('id');
    setSalvando(false);
    if (r.error) { notificar('erro', mensagemErro(r.error)); return; }
    if (!r.data?.length) { notificar('erro', 'Este item foi alterado por outra pessoa. Recarregue a página e tente de novo.'); return; }
    notificar('sucesso', atual ? 'Item alterado.' : 'Item incluído.');
    aoSalvar();
  }
  return (
    <Modal titulo={atual ? 'Editar item do checklist' : 'Novo item do checklist'} aberto aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Grupo" obrigatorio erro={erros.grupo}><input className="campo" maxLength={60} value={f.grupo} onChange={(e) => setF({ ...f, grupo: e.target.value })} /></Campo>
        <Campo rotulo="Ordem" obrigatorio erro={erros.ordem}><input className="campo" inputMode="numeric" value={f.ordem} onChange={(e) => setF({ ...f, ordem: e.target.value.replace(/\D/g, '') })} /></Campo>
        <Campo rotulo="Item" obrigatorio erro={erros.descricao} className="sm:col-span-2"><input className="campo" maxLength={200} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.critico} onChange={(e) => setF({ ...f, critico: e.target.checked })} />Item crítico</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.so_refrigerado} onChange={(e) => setF({ ...f, so_refrigerado: e.target.checked })} />Só baú refrigerado</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />Ativo</label>
        {atual && <div className="sm:col-span-2"><CampoMotivo rotulo="Motivo da alteração" valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>Salvar</Botao>
      </div>
    </Modal>
  );
}
