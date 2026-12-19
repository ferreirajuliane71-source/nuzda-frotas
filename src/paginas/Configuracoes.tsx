import { useCallback, useEffect, useState } from 'react';
import { Settings, UserPlus, KeyRound, Power, RefreshCw, Save, FlaskConical, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { formatarDataHora, formatarDecimal } from '../lib/formatos';
import { emailValido } from '../lib/validacoes';
import { NOME_PERFIL, type Configuracao, type Perfil, type RegistroAuditoria, type Usuario } from '../lib/tipos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Modal, Selo } from '../componentes/ui';
import { useNotificar } from '../componentes/notificacoes';
import { avisarMudancaDemo, useSituacaoDemo } from '../lib/demonstracao';

export interface UsoArmazenamento { banco_bytes: number; arquivos_bytes: number; banco_limite_bytes: number; arquivos_limite_bytes: number }

export function IndicadorCapacidade({ titulo, usado, limite }: { titulo: string; usado: number; limite: number }) {
  const pct = limite > 0 ? (usado / limite) * 100 : 0;
  const cor = pct >= 90 ? 'bg-red-600' : pct >= 80 ? 'bg-orange-500' : pct >= 70 ? 'bg-amber-400' : 'bg-green-500';
  const mb = (b: number) => `${formatarDecimal(b / 1024 / 1024, 1)} MB`;
  return (
    <div className="cartao p-4">
      <div className="mb-2 flex justify-between text-sm"><span className="font-medium">{titulo}</span><span>{formatarDecimal(pct, 1)}%</span></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${cor}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <div className="mt-2 text-xs text-slate-500">{mb(usado)} de {mb(limite)}{pct >= 70 && <span className="ml-2 font-semibold text-red-700">Atenção: acima de {pct >= 90 ? 90 : pct >= 80 ? 80 : 70}% do limite</span>}</div>
    </div>
  );
}

type Aba = 'usuarios' | 'parametros' | 'capacidade' | 'auditoria' | 'demonstracao';

export function Configuracoes() {
  const { suporte } = useAuth();
  const [aba, setAba] = useState<Aba>('usuarios');
  const abas: [Aba, string][] = [['usuarios', 'Usuários'], ['parametros', 'Parâmetros'],
    ...(suporte ? [['capacidade', 'Capacidade'] as [Aba, string]] : []), ['auditoria', 'Auditoria'], ['demonstracao', 'Demonstração']];
  return (
    <>
      <CabecalhoPagina titulo="Usuários e configurações" icone={<Settings className="h-5 w-5" />} cor="#64748B" />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {abas.map(([k, n]) => (
          <button key={k} onClick={() => setAba(k)}
            className={`border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap ${aba === k ? 'border-nuzda-600 text-nuzda-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{n}</button>
        ))}
      </div>
      {aba === 'usuarios' && <Usuarios />}
      {aba === 'parametros' && <Parametros />}
      {aba === 'capacidade' && suporte && <Capacidade />}
      {aba === 'auditoria' && <Auditoria />}
      {aba === 'demonstracao' && <Demonstracao />}
    </>
  );
}

async function chamarAdmin(corpo: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('admin-usuarios', { body: corpo });
  if (error) {
    // a função devolve { erro } com status 4xx
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json(); if (j?.erro) return j.erro; } catch { /* ignora */ }
    }
    return mensagemErro(error);
  }
  return data?.erro ?? null;
}

function Usuarios() {
  const { usuario: eu } = useAuth();
  const notificar = useNotificar();
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState(false);
  const [senhaDe, setSenhaDe] = useState<Usuario | null>(null);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('usuarios').select('*').order('nome');
    if (error) setErro(mensagemErro(error)); else setLista(data as Usuario[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function mudarPerfil(u: Usuario, perfil: Perfil) {
    const { data, error } = await supabase.from('usuarios').update({ perfil }).eq('id', u.id).eq('versao', u.versao).select('id');
    if (error) notificar('erro', mensagemErro(error));
    else if (!data?.length) notificar('erro', 'O usuário foi alterado por outra pessoa. A lista foi recarregada.');
    else notificar('sucesso', `Perfil de ${u.nome} alterado.`);
    await carregar();
  }

  async function alterarAcesso(u: Usuario) {
    if (!window.confirm(u.ativo ? `Desativar o acesso de ${u.nome}? O histórico dele será mantido.` : `Reativar o acesso de ${u.nome}?`)) return;
    const r = await chamarAdmin({ acao: 'alterar_acesso', id: u.id, ativo: !u.ativo });
    if (r) notificar('erro', r); else notificar('sucesso', u.ativo ? 'Acesso desativado.' : 'Acesso reativado.');
    await carregar();
  }

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!lista) return <Carregando />;
  return (
    <>
      <div className="mb-3 flex justify-end"><Botao icone={<UserPlus className="h-4 w-4" />} onClick={() => setNovo(true)}>Novo usuário</Botao></div>
      <div className="cartao overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id}>
                <td className="font-medium">{u.nome}{u.id === eu?.id && <span className="ml-1 text-xs text-slate-400">(você)</span>}</td>
                <td>{u.email}</td>
                <td>
                  <select className="campo w-auto py-1" value={u.perfil} disabled={u.id === eu?.id} onChange={(e) => mudarPerfil(u, e.target.value as Perfil)}>
                    {Object.entries(NOME_PERFIL).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select>
                </td>
                <td>{u.ativo ? <Selo cor="verde">Ativo</Selo> : <Selo cor="cinza">Desativado</Selo>}</td>
                <td className="text-right whitespace-nowrap">
                  <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Redefinir senha" onClick={() => setSenhaDe(u)}><KeyRound className="h-4 w-4" /></button>
                  {u.id !== eu?.id && (
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title={u.ativo ? 'Desativar acesso' : 'Reativar acesso'} onClick={() => alterarAcesso(u)}>
                      {u.ativo ? <Power className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">Motoristas não precisam de usuário: eles usam o link do checklist (Fase 3).</p>
      <ModalNovoUsuario aberto={novo} aoFechar={() => setNovo(false)} aoCriar={async () => { setNovo(false); notificar('sucesso', 'Usuário criado.'); await carregar(); }} />
      <ModalSenha usuario={senhaDe} aoFechar={() => setSenhaDe(null)} aoSalvar={() => { setSenhaDe(null); notificar('sucesso', 'Senha redefinida.'); }} />
    </>
  );
}

function ModalNovoUsuario({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: () => void }) {
  const [f, setF] = useState({ nome: '', email: '', perfil: 'gestor' as Perfil, senha: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (aberto) { setF({ nome: '', email: '', perfil: 'gestor', senha: '' }); setErro(''); } }, [aberto]);

  async function criar() {
    if (f.nome.trim().length < 2) return setErro('Informe o nome.');
    if (!emailValido(f.email)) return setErro('E-mail inválido.');
    if (f.senha.length < 8) return setErro('A senha inicial precisa ter pelo menos 8 caracteres.');
    setEnviando(true);
    const r = await chamarAdmin({ acao: 'criar', ...f });
    setEnviando(false);
    if (r) setErro(r); else aoCriar();
  }

  return (
    <Modal titulo="Novo usuário" aberto={aberto} aoFechar={aoFechar}>
      <div className="space-y-4">
        <Campo rotulo="Nome" obrigatorio><input className="campo" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="E-mail (login)" obrigatorio><input className="campo" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
        <Campo rotulo="Perfil" obrigatorio>
          <select className="campo" value={f.perfil} onChange={(e) => setF({ ...f, perfil: e.target.value as Perfil })}>
            {Object.entries(NOME_PERFIL).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Senha inicial" obrigatorio ajuda="Mínimo 8 caracteres. Entregue à pessoa por um canal seguro.">
          <input className="campo" type="text" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} />
        </Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>Cancelar</Botao>
          <Botao carregando={enviando} onClick={criar}>Criar usuário</Botao>
        </div>
      </div>
    </Modal>
  );
}

function ModalSenha({ usuario, aoFechar, aoSalvar }: { usuario: Usuario | null; aoFechar: () => void; aoSalvar: () => void }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setSenha(''); setErro(''); }, [usuario]);
  async function salvar() {
    if (senha.length < 8) return setErro('Mínimo 8 caracteres.');
    setEnviando(true);
    const r = await chamarAdmin({ acao: 'redefinir_senha', id: usuario!.id, senha });
    setEnviando(false);
    if (r) setErro(r); else aoSalvar();
  }
  return (
    <Modal titulo={`Redefinir senha — ${usuario?.nome ?? ''}`} aberto={!!usuario} aoFechar={aoFechar}>
      <div className="space-y-4">
        <Campo rotulo="Nova senha" obrigatorio><input className="campo" type="text" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>Cancelar</Botao>
          <Botao carregando={enviando} onClick={salvar}>Salvar senha</Botao>
        </div>
      </div>
    </Modal>
  );
}

function Parametros() {
  const notificar = useNotificar();
  const [lista, setLista] = useState<Configuracao[] | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('configuracoes').select('*').order('chave');
    setLista((data ?? []) as Configuracao[]);
    setValores(Object.fromEntries((data ?? []).map((c) => [c.chave, String(c.valor)])));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(c: Configuracao) {
    const n = Number(valores[c.chave].replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) { notificar('erro', 'Informe um número válido, maior ou igual a zero.'); return; }
    setSalvando(c.chave);
    const { data, error } = await supabase.from('configuracoes').update({ valor: n }).eq('chave', c.chave).select('chave');
    setSalvando(null);
    if (error) notificar('erro', mensagemErro(error));
    else if (!data?.length) notificar('erro', 'Não foi possível salvar.');
    else { notificar('sucesso', 'Parâmetro salvo.'); await carregar(); }
  }

  if (!lista) return <Carregando />;
  return (
    <div className="cartao divide-y divide-slate-100">
      {lista.map((c) => (
        <div key={c.chave} role="group" aria-label={c.descricao} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-[220px] flex-1">
            <div className="text-sm font-medium text-slate-800">{c.descricao}</div>
            <div className="text-xs text-slate-400">Alterado em {formatarDataHora(c.atualizado_em)}</div>
          </div>
          <input className="campo w-28" inputMode="decimal" aria-label={`Valor: ${c.descricao}`} value={valores[c.chave] ?? ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} />
          <Botao variante="secundario" icone={<Save className="h-4 w-4" />} carregando={salvando === c.chave}
            disabled={valores[c.chave] === String(c.valor)} onClick={() => salvar(c)}>Salvar</Botao>
        </div>
      ))}
    </div>
  );
}

const FRASE_REMOCAO = 'REMOVER DEMONSTRAÇÃO';

/** Dados fictícios para a homologação (seção 28 do escopo): carregar e remover, só a administradora (conferido no banco). */
function Demonstracao() {
  const notificar = useNotificar();
  const situacao = useSituacaoDemo();
  const [ocupado, setOcupado] = useState(false);
  const [remover, setRemover] = useState(false);
  const [frase, setFrase] = useState('');
  const [erro, setErro] = useState('');

  const carregar = async () => {
    setOcupado(true); setErro('');
    const { error } = await supabase.rpc('carregar_dados_demo');
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    notificar('sucesso', 'Dados de demonstração carregados.');
    avisarMudancaDemo();
  };
  const confirmarRemocao = async () => {
    setOcupado(true); setErro('');
    const { error } = await supabase.rpc('remover_dados_demo', { p_confirmacao: frase.trim() });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    notificar('sucesso', 'Dados de demonstração removidos.');
    setRemover(false); setFrase('');
    avisarMudancaDemo();
  };

  if (!situacao) return <Carregando />;
  return (
    <div className="max-w-3xl space-y-4">
      <div className="cartao space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><FlaskConical className="h-5 w-5 text-amber-500" />Dados de demonstração</h2>
        <p className="text-sm text-slate-600">
          Poucos registros fictícios para testar o sistema no computador e no celular antes da implantação: 3 caminhões (DEM1A01,
          DEM2B02, DEM3C03), 3 motoristas, 7 abastecimentos, 2 trocas de óleo, 2 serviços de pneus, 1 manutenção preventiva e
          1 corretiva, 1 checklist sem problema, 1 com irregularidade, 1 caminhão com checklist pendente, 2 apólices (uma
          vigente e uma perto do vencimento) e 1 proposta de renovação. Tudo é editável e marcado como demonstração.
        </p>
        {situacao.carregados ? (
          <Aviso tipo="alerta">Carregados em {formatarDataHora(situacao.carregado_em!)}: {situacao.veiculos} veículos, {situacao.motoristas} motoristas e {situacao.apolices} apólices de demonstração.</Aviso>
        ) : (
          <Aviso>Nenhum dado de demonstração carregado.</Aviso>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex flex-wrap gap-2">
          {!situacao.carregados && <Botao icone={<FlaskConical className="h-4 w-4" />} carregando={ocupado} onClick={carregar}>Carregar dados de demonstração</Botao>}
          {situacao.carregados && <Botao variante="perigo" icone={<Trash2 className="h-4 w-4" />} onClick={() => { setErro(''); setRemover(true); }}>Remover dados de demonstração</Botao>}
        </div>
      </div>
      <Aviso>A remoção apaga só o que a demonstração criou e tudo o que foi lançado nos caminhões de demonstração durante os testes. Registros reais não são tocados. A operação fica registrada na auditoria.</Aviso>
      <Modal titulo="Remover dados de demonstração" aberto={remover} aoFechar={() => setRemover(false)} largura="max-w-md">
        <div className="space-y-4">
          <p className="text-sm text-slate-700">Isto apaga os caminhões, motoristas e apólices de demonstração e todos os lançamentos feitos neles. Não dá para desfazer.</p>
          <Campo rotulo={`Digite ${FRASE_REMOCAO} para confirmar`} obrigatorio>
            <input className="campo" value={frase} onChange={(e) => setFrase(e.target.value)} autoComplete="off" />
          </Campo>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <div className="flex justify-end gap-2">
            <Botao variante="secundario" onClick={() => setRemover(false)}>Cancelar</Botao>
            <Botao variante="perigo" carregando={ocupado} disabled={frase.trim() !== FRASE_REMOCAO} onClick={confirmarRemocao}>Remover</Botao>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Capacidade() {
  const [uso, setUso] = useState<UsoArmazenamento | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    supabase.rpc('uso_armazenamento').then(({ data, error }) => {
      if (error) setErro(mensagemErro(error)); else setUso((data as UsoArmazenamento[])[0]);
    });
  }, []);
  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!uso) return <Carregando />;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <IndicadorCapacidade titulo="Banco de dados" usado={uso.banco_bytes} limite={uso.banco_limite_bytes} />
        <IndicadorCapacidade titulo="Arquivos (fotos e PDFs)" usado={uso.arquivos_bytes} limite={uso.arquivos_limite_bytes} />
      </div>
      <Aviso>O banco vazio já ocupa algumas dezenas de MB com estruturas do próprio Supabase. Alertas aparecem em 70%, 80% e 90%. Nada é apagado automaticamente para liberar espaço.</Aviso>
    </div>
  );
}

function Auditoria() {
  const [lista, setLista] = useState<RegistroAuditoria[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from('auditoria').select('*').order('em', { ascending: false }).limit(100).then(async ({ data }) => {
      setLista((data ?? []) as RegistroAuditoria[]);
      const { data: us } = await supabase.from('usuarios').select('id, nome');
      setNomes(Object.fromEntries((us ?? []).map((u) => [u.id, u.nome])));
    });
  }, []);
  if (!lista) return <Carregando />;
  const tabela: Record<string, string> = { veiculos: 'Veículo', motoristas: 'Motorista', usuarios: 'Usuário', configuracoes: 'Configuração', veiculo_metas_consumo: 'Meta de consumo' };
  return (
    <div className="cartao overflow-x-auto">
      <table className="tabela">
        <thead><tr><th>Data e hora</th><th>Usuário</th><th>Cadastro</th><th>Ação</th><th>Campos alterados</th><th>Justificativa</th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-slate-500">Nenhum registro.</td></tr>}
          {lista.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{formatarDataHora(r.em)}</td>
              <td>{r.usuario_id ? nomes[r.usuario_id] ?? '—' : 'Sistema'}</td>
              <td>{tabela[r.tabela] ?? r.tabela}</td>
              <td>{r.acao === 'INSERT' ? 'Cadastro' : r.acao === 'UPDATE' ? 'Alteração' : 'Exclusão'}</td>
              <td className="max-w-xs truncate">{r.acao === 'UPDATE' ? Object.keys(r.depois ?? {}).join(', ') : ''}</td>
              <td className="max-w-xs truncate">{r.justificativa ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
