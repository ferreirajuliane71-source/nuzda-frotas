// Checklist semanal pelo link do motorista (sem login). Data é a do servidor; tudo é validado no banco.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Camera, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { comprimirFoto, enviarFotoLink } from '../lib/fotos';
import { formatarData } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { Aviso, Botao, Campo } from '../componentes/ui';

export interface ItemChecklist { id: string; grupo: string; descricao: string; critico: boolean; so_refrigerado: boolean }
export interface DadosLink {
  motoristas: { id: string; nome: string }[];
  veiculos: { id: string; placa: string; modelo: string; refrigerado?: boolean; checklist?: boolean }[];
  itens?: ItemChecklist[];
  max_fotos?: number;
  hoje: string;
}
export interface ResultadoChecklist { placa: string; criticos: string[]; naoConformes: number; avisos: string[] }

type Resposta = 'conforme' | 'nao_conforme' | 'nao_se_aplica';
const OPCOES: [Resposta, string, string][] = [
  ['conforme', 'Conforme', 'border-green-600 bg-green-50 text-green-800'],
  ['nao_conforme', 'Não conforme', 'border-red-600 bg-red-50 text-red-800'],
  ['nao_se_aplica', 'Não se aplica', 'border-slate-500 bg-slate-100 text-slate-800'],
];
const grande = 'campo py-3 text-base';

function semAcento(s: string) {
  return s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Nome do motorista: campo de busca + lista */
export function SelecaoNome({ motoristas, valor, aoMudar, erro }:
  { motoristas: DadosLink['motoristas']; valor: string; aoMudar: (id: string) => void; erro?: string }) {
  const [busca, setBusca] = useState('');
  const nomes = useMemo(() => {
    const b = semAcento(busca.trim());
    return b ? motoristas.filter((m) => semAcento(m.nome).includes(b)) : motoristas;
  }, [busca, motoristas]);
  return (
    <Campo rotulo="Seu nome" obrigatorio erro={erro}>
      <input className={grande} placeholder="Digite para procurar" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Procurar nome" />
      <select className={`${grande} mt-2`} value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label="Seu nome">
        <option value="">Escolha seu nome ({nomes.length})</option>
        {nomes.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
      </select>
    </Campo>
  );
}

export function FormChecklist({ codigo, dados, aoVoltar, aoEnviar }:
  { codigo: string; dados: DadosLink; aoVoltar: () => void; aoEnviar: (r: ResultadoChecklist) => void }) {
  // identificador do envio: se a internet cair e ele tocar de novo, o banco não duplica
  const [codigoEnvio] = useState(() => crypto.randomUUID());
  const [motorista, setMotorista] = useState('');
  const [veiculoId, setVeiculoId] = useState('');
  const [km, setKm] = useState('');
  const [obs, setObs] = useState('');
  const [respostas, setRespostas] = useState<Record<string, { resposta?: Resposta; descricao: string }>>({});
  const [fotos, setFotos] = useState<{ blob: Blob; previa: string }[]>([]);
  const [enviadas, setEnviadas] = useState<{ blob: Blob; caminho: string }[]>([]);
  const [preparandoFoto, setPreparandoFoto] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroEnvio, setErroEnvio] = useState('');
  const [enviando, setEnviando] = useState(false);
  const maxFotos = dados.max_fotos ?? 3;
  const veiculo = dados.veiculos.find((v) => v.id === veiculoId);
  const itens = useMemo(() => (dados.itens ?? []).filter((i) => !i.so_refrigerado || veiculo?.refrigerado), [dados.itens, veiculo]);
  const grupos = useMemo(() => {
    const g: [string, ItemChecklist[]][] = [];
    for (const i of itens) {
      const ultimo = g[g.length - 1];
      if (ultimo && ultimo[0] === i.grupo) ultimo[1].push(i); else g.push([i.grupo, [i]]);
    }
    return g;
  }, [itens]);
  const respondidos = itens.filter((i) => respostas[i.id]?.resposta).length;
  // libera as prévias das fotos ao sair da tela
  const fotosAtuais = useRef(fotos);
  fotosAtuais.current = fotos;
  useEffect(() => () => { fotosAtuais.current.forEach((f) => URL.revokeObjectURL(f.previa)); }, []);

  function responder(id: string, r: Partial<{ resposta: Resposta; descricao: string }>) {
    setRespostas((x) => ({ ...x, [id]: { ...x[id], ...r, descricao: r.descricao ?? x[id]?.descricao ?? '' } }));
    setErros((x) => ({ ...x, [id]: '' }));
  }

  async function adicionarFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setPreparandoFoto(true); setErros((x) => ({ ...x, fotos: '' }));
    try {
      const blob = await comprimirFoto(arquivo, 150);
      setFotos((x) => [...x, { blob, previa: URL.createObjectURL(blob) }].slice(0, maxFotos));
    } catch (e) {
      setErros((x) => ({ ...x, fotos: (e as Error).message }));
    } finally {
      setPreparandoFoto(false);
    }
  }

  async function finalizar() {
    const e: Record<string, string> = {};
    if (!motorista) e.motorista = 'Escolha o seu nome.';
    if (!veiculoId) e.veiculo = 'Escolha a placa.';
    if (!km || Number(km) <= 0) e.km = 'Informe a quilometragem do painel.';
    for (const i of itens) {
      const r = respostas[i.id];
      if (!r?.resposta) e[i.id] = 'Responda este item.';
      else if (r.resposta === 'nao_conforme' && r.descricao.trim().length < 3) e[i.id] = 'Descreva o problema.';
    }
    setErros(e);
    if (Object.keys(e).length) {
      setErroEnvio(veiculoId && respondidos < itens.length
        ? `Faltam ${itens.length - respondidos} item(ns) para responder.` : 'Confira os campos marcados em vermelho.');
      return;
    }
    setEnviando(true); setErroEnvio('');
    // fotos: numeradas 1, 2, 3 na ordem da tela; reaproveita as que já subiram
    const caminhos: string[] = [];
    const novas = [...enviadas];
    try {
      for (let n = 0; n < fotos.length; n++) {
        const ja = novas[n]?.blob === fotos[n].blob ? novas[n].caminho : '';
        const caminho = ja || await enviarFotoLink(codigo, codigoEnvio, fotos[n].blob, 'checklist', n + 1);
        novas[n] = { blob: fotos[n].blob, caminho };
        caminhos.push(caminho);
      }
    } catch (err) {
      setEnviadas(novas);
      setEnviando(false);
      setErroEnvio(`${(err as Error).message} Nada foi perdido: toque em Finalizar de novo.`);
      return;
    }
    setEnviadas(novas);
    const { data, error } = await supabase.rpc('link_registrar_checklist', {
      p_codigo: codigo, p_codigo_envio: codigoEnvio, p_motorista_id: motorista, p_veiculo_id: veiculoId, p_km: Number(km),
      p_respostas: itens.map((i) => ({ item_id: i.id, resposta: respostas[i.id].resposta,
        descricao: respostas[i.id].descricao.trim() || null })),
      p_observacoes: obs.trim() || null, p_fotos: caminhos,
    });
    setEnviando(false);
    if (error) { setErroEnvio(`${mensagemErro(error)} Nada foi perdido: confira e toque em Finalizar de novo.`); return; }
    const r = data as { criticos?: string[]; nao_conformes?: number; avisos?: string[] };
    aoEnviar({ placa: exibirPlaca(veiculo?.placa ?? ''), criticos: r.criticos ?? [], naoConformes: r.nao_conformes ?? 0, avisos: r.avisos ?? [] });
  }

  return (
    <div className="space-y-4">
      <button onClick={aoVoltar} className="flex items-center gap-1 text-sm font-medium text-nuzda-700"><ArrowLeft className="h-4 w-4" />Voltar</button>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Checklist semanal</h2>
        <p className="text-sm text-slate-500">Data: {formatarData(dados.hoje)} (hoje)</p>
      </div>
      <div className="cartao space-y-4 p-4">
        <SelecaoNome motoristas={dados.motoristas} valor={motorista} aoMudar={setMotorista} erro={erros.motorista} />
        <Campo rotulo="Placa" obrigatorio erro={erros.veiculo}>
          <select className={grande} value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">Escolha a placa</option>
            {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{exibirPlaca(v.placa)} — {v.modelo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Km do painel" obrigatorio erro={erros.km}>
          <input className={grande} inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, '').slice(0, 7))} />
        </Campo>
      </div>

      {!veiculoId && <Aviso>Escolha a placa para ver os itens do checklist.</Aviso>}
      {veiculoId && grupos.map(([grupo, lista]) => (
        <section key={grupo} className="cartao space-y-4 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-nuzda-700">{grupo}</h3>
          {lista.map((i) => {
            const r = respostas[i.id];
            return (
              <fieldset key={i.id} className="space-y-2 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                <legend className="text-base font-semibold text-slate-900">
                  {i.descricao}{i.critico && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-bold text-red-700">Crítico</span>}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {OPCOES.map(([valor, nome, cor]) => (
                    <button key={valor} type="button" aria-pressed={r?.resposta === valor} onClick={() => responder(i.id, { resposta: valor })}
                      className={`rounded-xl border-2 px-1 py-3 text-sm font-semibold leading-tight ${r?.resposta === valor ? cor : 'border-slate-200 bg-painel text-slate-600'}`}>
                      {nome}
                    </button>
                  ))}
                </div>
                {r?.resposta === 'nao_conforme' && (
                  <>
                    {i.critico && (
                      <div className="flex items-start gap-2 rounded-xl bg-red-600 p-3 text-sm font-bold text-white" role="alert">
                        <AlertTriangle className="h-5 w-5 shrink-0" />Item crítico: comunique o responsável antes de circular.
                      </div>
                    )}
                    <textarea className="campo text-base" rows={2} maxLength={1000} placeholder="Descreva o problema"
                      aria-label={`Descreva o problema: ${i.descricao}`} value={r.descricao}
                      onChange={(e) => responder(i.id, { descricao: e.target.value })} />
                  </>
                )}
                {erros[i.id] && <span className="block text-xs text-red-600" role="alert">{erros[i.id]}</span>}
              </fieldset>
            );
          })}
        </section>
      ))}

      {veiculoId && (
        <div className="cartao space-y-4 p-4">
          <div>
            <span className="rotulo">Fotos (opcional, até {maxFotos})</span>
            {fotos.length > 0 && (
              <div className="mb-2 grid grid-cols-3 gap-2">
                {fotos.map((f, n) => (
                  <div key={f.previa} className="relative">
                    <img src={f.previa} alt={`Foto ${n + 1} do checklist`} className="h-24 w-full rounded-lg border border-slate-200 object-cover" />
                    <button type="button" aria-label={`Remover foto ${n + 1}`} disabled={enviando}
                      onClick={() => { URL.revokeObjectURL(f.previa); setFotos((x) => x.filter((_, k) => k !== n)); }}
                      className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-red-600 shadow"><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}
            {fotos.length < maxFotos && (
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-nuzda-300 bg-nuzda-50 px-3 py-3 text-base font-semibold text-nuzda-800">
                <Camera className="h-5 w-5" />{preparandoFoto ? 'Preparando a foto…' : 'Adicionar foto'}
                <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Adicionar foto do checklist"
                  disabled={preparandoFoto || enviando} onChange={(e) => { void adicionarFoto(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}
            {erros.fotos && <span className="mt-1 block text-xs text-red-600" role="alert">{erros.fotos}</span>}
          </div>
          <Campo rotulo="Observações gerais">
            <textarea className="campo text-base" rows={2} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
          </Campo>
        </div>
      )}

      {veiculoId && <p className="text-center text-sm text-slate-600">{respondidos} de {itens.length} itens respondidos</p>}
      {erroEnvio && <Aviso tipo="erro">{erroEnvio}</Aviso>}
      <Botao className="w-full py-4 text-lg font-bold uppercase" carregando={enviando} disabled={enviando || preparandoFoto} onClick={finalizar}>
        Finalizar checklist
      </Botao>
    </div>
  );
}
