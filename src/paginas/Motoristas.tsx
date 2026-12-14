import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { IdCard, Plus, Search, Pencil, Power, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { diasAte, formatarData } from '../lib/formatos';
import { cnhValida, emailValido, formatarTelefone, telefoneValido, exibirPlaca } from '../lib/validacoes';
import { CATEGORIAS_CNH, type Motorista, type Veiculo } from '../lib/tipos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Paginacao, Selo } from '../componentes/ui';
import { ModalJustificativa } from '../componentes/ModalJustificativa';
import { useNotificar } from '../componentes/notificacoes';

const POR_PAGINA = 25;

export function SeloCnh({ validade, antecedencia }: { validade: string | null; antecedencia: number }) {
  if (!validade) return <Selo cor="cinza">Não informada</Selo>;
  const d = diasAte(validade);
  if (d < 0) return <Selo cor="vermelho">Vencida</Selo>;
  if (d <= antecedencia) return <Selo cor="amarelo">Vence em {d} dia(s)</Selo>;
  return <Selo cor="verde">Válida</Selo>;
}

export function Motoristas() {
  const notificar = useNotificar();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [situacao, setSituacao] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<Motorista[] | null>(null);
  const [total, setTotal] = useState(0);
  const [erro, setErro] = useState('');
  const [antecedencia, setAntecedencia] = useState(30);
  const [veiculos, setVeiculos] = useState<Pick<Veiculo, 'id' | 'placa'>[]>([]);
  const [editando, setEditando] = useState<Motorista | 'novo' | null>(null);
  const [alterandoAtivo, setAlterandoAtivo] = useState<Motorista | null>(null);

  const carregar = useCallback(async () => {
    let q = supabase.from('motoristas').select('*', { count: 'exact' }).order('nome_completo');
    if (situacao !== 'todos') q = q.eq('ativo', situacao === 'ativos');
    if (termo) q = q.ilike('nome_completo', `%${termo.replace(/[%_]/g, '')}%`);
    const { data, error, count } = await q.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
    if (error) { setErro(mensagemErro(error)); return; }
    setLista(data as Motorista[]);
    setTotal(count ?? 0);
  }, [situacao, termo, pagina]);

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    supabase.from('configuracoes').select('valor').eq('chave', 'cnh_alerta_dias').maybeSingle()
      .then(({ data }) => setAntecedencia(Number(data?.valor ?? 30)));
    supabase.from('veiculos').select('id, placa').neq('status', 'inativo').order('placa').then(({ data }) => setVeiculos(data ?? []));
  }, []);

  // abrir direto pela Central de alertas (?id=)
  const idParam = params.get('id');
  useEffect(() => {
    if (!idParam) return;
    supabase.from('motoristas').select('*').eq('id', idParam).maybeSingle().then(({ data }) => {
      if (data) setEditando(data as Motorista);
      setParams({}, { replace: true });
    });
  }, [idParam, setParams]);

  const placaPorId = Object.fromEntries(veiculos.map((v) => [v.id, exibirPlaca(v.placa)]));

  return (
    <>
      <CabecalhoPagina titulo="Motoristas" subtitulo="Cadastro próprio do NUZDA FROTAS" icone={<IdCard className="h-5 w-5" />} cor="#0D9488"
        acoes={<Botao icone={<Plus className="h-4 w-4" />} onClick={() => setEditando('novo')}>Novo motorista</Botao>} />

      <div className="cartao mb-4 flex flex-wrap items-end gap-3 p-3">
        <form className="flex min-w-[220px] flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); setPagina(1); setTermo(busca.trim()); }}>
          <input className="campo" placeholder="Pesquisar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Botao type="submit" variante="secundario" icone={<Search className="h-4 w-4" />}>Pesquisar</Botao>
        </form>
        <select className="campo w-auto" value={situacao} onChange={(e) => { setPagina(1); setSituacao(e.target.value as typeof situacao); }} aria-label="Situação">
          <option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option>
        </select>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-hidden">
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Nome</th><th className="hidden sm:table-cell">Telefone</th><th className="hidden md:table-cell">CNH</th><th>Validade CNH</th><th className="hidden lg:table-cell">Veículo habitual</th><th /></tr></thead>
              <tbody>
                {lista.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">Nenhum motorista encontrado.</td></tr>}
                {lista.map((m) => (
                  <tr key={m.id} className={m.ativo ? '' : 'text-slate-400'}>
                    <td className="font-medium">{m.nome_completo} {!m.ativo && <Selo cor="cinza">Inativo</Selo>}</td>
                    <td className="hidden whitespace-nowrap sm:table-cell">{formatarTelefone(m.telefone)}</td>
                    <td className="hidden md:table-cell">{m.cnh_categoria ?? '—'}</td>
                    <td className="whitespace-nowrap">{m.cnh_validade ? formatarData(m.cnh_validade) : ''} {m.ativo && <SeloCnh validade={m.cnh_validade} antecedencia={antecedencia} />}</td>
                    <td className="hidden lg:table-cell">{m.veiculo_habitual_id ? placaPorId[m.veiculo_habitual_id] ?? '—' : '—'}</td>
                    <td className="text-right whitespace-nowrap">
                      {m.ativo && <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Editar" onClick={() => setEditando(m)}><Pencil className="h-4 w-4" /></button>}
                      <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title={m.ativo ? 'Inativar' : 'Reativar'} onClick={() => setAlterandoAtivo(m)}>
                        {m.ativo ? <Power className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacao pagina={pagina} total={total} porPagina={POR_PAGINA} aoMudar={setPagina} />
        </div>
      )}

      <FormMotorista motorista={editando} veiculos={veiculos} aoFechar={() => setEditando(null)}
        aoSalvar={async (msg) => { setEditando(null); notificar('sucesso', msg); await carregar(); }} />

      <ModalJustificativa titulo={alterandoAtivo?.ativo ? 'Inativar motorista' : 'Reativar motorista'} aberto={!!alterandoAtivo}
        aoFechar={() => setAlterandoAtivo(null)} textoBotao={alterandoAtivo?.ativo ? 'Inativar' : 'Reativar'} perigo={alterandoAtivo?.ativo}
        aoConfirmar={async (j) => {
          const m = alterandoAtivo!;
          const { error } = await supabase.rpc('alterar_ativo_motorista', { p_motorista_id: m.id, p_ativo: !m.ativo, p_justificativa: j, p_versao: m.versao });
          if (error) return mensagemErro(error);
          notificar('sucesso', m.ativo ? 'Motorista inativado. O histórico foi preservado.' : 'Motorista reativado.');
          await carregar();
          return null;
        }}>
        <p className="text-sm text-slate-600"><strong>{alterandoAtivo?.nome_completo}</strong>{alterandoAtivo?.ativo ? ' deixará de aparecer nas seleções, mas nenhum registro será apagado.' : ' voltará a aparecer nas seleções.'}</p>
      </ModalJustificativa>
    </>
  );
}

const VAZIO = { nome_completo: '', telefone: '', email: '', cnh_numero: '', cnh_categoria: '', cnh_validade: '', veiculo_habitual_id: '', observacoes: '' };

function FormMotorista({ motorista, veiculos, aoFechar, aoSalvar }: {
  motorista: Motorista | 'novo' | null; veiculos: Pick<Veiculo, 'id' | 'placa'>[];
  aoFechar: () => void; aoSalvar: (msg: string) => Promise<void>;
}) {
  const [f, setF] = useState(VAZIO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const novo = motorista === 'novo';

  useEffect(() => {
    setErros({}); setErro(''); setAlterado(false);
    if (motorista && motorista !== 'novo') {
      setF({
        nome_completo: motorista.nome_completo, telefone: formatarTelefone(motorista.telefone), email: motorista.email ?? '',
        cnh_numero: motorista.cnh_numero ?? '', cnh_categoria: motorista.cnh_categoria ?? '', cnh_validade: motorista.cnh_validade ?? '',
        veiculo_habitual_id: motorista.veiculo_habitual_id ?? '', observacoes: motorista.observacoes ?? '',
      });
    } else setF(VAZIO);
  }, [motorista]);

  const mudar = (c: keyof typeof VAZIO, v: string) => { setF((x) => ({ ...x, [c]: v })); setAlterado(true); };

  function fechar() {
    if (alterado && !window.confirm('Há alterações não salvas. Fechar mesmo assim?')) return;
    aoFechar();
  }

  async function salvar() {
    const e: Record<string, string> = {};
    if (f.nome_completo.trim().split(/\s+/).length < 2) e.nome_completo = 'Informe o nome completo.';
    if (f.telefone && !telefoneValido(f.telefone)) e.telefone = 'DDD + número.';
    if (f.email && !emailValido(f.email)) e.email = 'E-mail inválido.';
    if (f.cnh_numero && !cnhValida(f.cnh_numero)) e.cnh_numero = '11 números.';
    setErros(e);
    if (Object.keys(e).length) { setErro('Corrija os campos destacados.'); return; }
    const dados = {
      nome_completo: f.nome_completo, telefone: f.telefone || null, email: f.email || null, cnh_numero: f.cnh_numero || null,
      cnh_categoria: f.cnh_categoria || null, cnh_validade: f.cnh_validade || null,
      veiculo_habitual_id: f.veiculo_habitual_id || null, observacoes: f.observacoes.trim() || null,
    };
    setSalvando(true); setErro('');
    if (novo) {
      const { error } = await supabase.from('motoristas').insert(dados);
      setSalvando(false);
      if (error) { setErro(mensagemErro(error)); return; }
      await aoSalvar('Motorista cadastrado.');
    } else {
      const m = motorista as Motorista;
      const { data, error } = await supabase.from('motoristas').update(dados).eq('id', m.id).eq('versao', m.versao).select('id');
      setSalvando(false);
      if (error) { setErro(mensagemErro(error)); return; }
      if (!data?.length) { setErro('Este motorista foi alterado por outra pessoa. Feche e abra de novo para ver a versão atual.'); return; }
      await aoSalvar('Alterações salvas.');
    }
  }

  const c = (k: string) => `campo ${erros[k] ? 'campo-erro' : ''}`;
  return (
    <Modal titulo={novo ? 'Novo motorista' : 'Editar motorista'} aberto={!!motorista} aoFechar={fechar} largura="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome completo" obrigatorio erro={erros.nome_completo} className="sm:col-span-2">
          <input className={c('nome_completo')} value={f.nome_completo} onChange={(e) => mudar('nome_completo', e.target.value)} />
        </Campo>
        <Campo rotulo="Telefone" erro={erros.telefone}><input className={c('telefone')} inputMode="tel" value={f.telefone} onChange={(e) => mudar('telefone', e.target.value)} placeholder="(65) 99999-0000" /></Campo>
        <Campo rotulo="E-mail" erro={erros.email}><input className={c('email')} type="email" value={f.email} onChange={(e) => mudar('email', e.target.value)} /></Campo>
        <Campo rotulo="Número da CNH" erro={erros.cnh_numero}><input className={c('cnh_numero')} inputMode="numeric" value={f.cnh_numero} onChange={(e) => mudar('cnh_numero', e.target.value)} /></Campo>
        <Campo rotulo="Categoria da CNH">
          <select className="campo" value={f.cnh_categoria} onChange={(e) => mudar('cnh_categoria', e.target.value)}>
            <option value="">—</option>{CATEGORIAS_CNH.map((x) => <option key={x}>{x}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Validade da CNH"><input className="campo" type="date" value={f.cnh_validade} onChange={(e) => mudar('cnh_validade', e.target.value)} /></Campo>
        <Campo rotulo="Veículo habitual" ajuda="Opcional; não impede substituições.">
          <select className="campo" value={f.veiculo_habitual_id} onChange={(e) => mudar('veiculo_habitual_id', e.target.value)}>
            <option value="">Nenhum</option>{veiculos.map((v) => <option key={v.id} value={v.id}>{exibirPlaca(v.placa)}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Observações" className="sm:col-span-2"><textarea className="campo" rows={2} maxLength={2000} value={f.observacoes} onChange={(e) => mudar('observacoes', e.target.value)} /></Campo>
      </div>
      {erro && <div className="mt-4"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={fechar} disabled={salvando}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{novo ? 'Cadastrar' : 'Salvar'}</Botao>
      </div>
    </Modal>
  );
}
