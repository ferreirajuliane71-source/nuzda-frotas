import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bell, Check, CheckCheck, Undo2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { diasAte, formatarData, formatarDecimal, formatarKm } from '../lib/formatos';
import { mensagemErro } from '../lib/erros';
import { exibirPlaca } from '../lib/validacoes';
import { CATEGORIAS_MANUTENCAO, ORIGENS_LEITURA, TIPOS_DIVERGENCIA } from '../lib/rotulos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, Selo } from '../componentes/ui';
import { useNotificar } from '../componentes/notificacoes';

export interface Alerta {
  chave: string; grupo: string; titulo: string; assunto: string; link: string; detalhe: string; gravidade: 'vermelho' | 'amarelo';
}

/**
 * Alertas calculados na hora a partir dos cadastros e lançamentos (nenhum registro diário é criado).
 * Cada consulta respeita o perfil: o banco só devolve o que a pessoa pode ver.
 */
export async function buscarAlertas(gestao: boolean, suporte = false): Promise<Alerta[]> {
  const lista: Alerta[] = [];
  const consultas: Promise<void>[] = [];

  if (gestao) {
    consultas.push((async () => {
      const { data: conf } = await supabase.from('configuracoes').select('valor').eq('chave', 'cnh_alerta_dias').maybeSingle();
      const limite = new Date(Date.now() + Number(conf?.valor ?? 30) * 86_400_000).toISOString().slice(0, 10);
      const { data, error } = await supabase.from('motoristas').select('id, nome_completo, cnh_validade').eq('ativo', true)
        .not('cnh_validade', 'is', null).lte('cnh_validade', limite).order('cnh_validade');
      if (error) throw error;
      for (const m of data ?? []) {
        const dias = diasAte(m.cnh_validade as string);
        lista.push({ chave: `cnh-${m.id}`, grupo: 'CNH', titulo: dias < 0 ? 'CNH vencida' : 'CNH próxima do vencimento',
          assunto: m.nome_completo, link: `/motoristas?id=${m.id}`, gravidade: dias <= 0 ? 'vermelho' : 'amarelo',
          detalhe: `Validade ${formatarData(m.cnh_validade)} · ${dias < 0 ? `vencida há ${-dias} dia(s)` : dias === 0 ? 'vence hoje' : `vence em ${dias} dia(s)`}` });
      }
    })());
    consultas.push((async () => {
      const { data, error } = await supabase.from('divergencias_combustivel').select('id, tipo, data_fim, detalhe, veiculos(placa)')
        .eq('status', 'aguardando_analise').order('data_fim', { ascending: false }).limit(200);
      if (error) throw error;
      for (const d of (data ?? []) as unknown as { id: string; tipo: string; data_fim: string; detalhe: string; veiculos: { placa: string } }[]) {
        lista.push({ chave: `div-${d.id}`, grupo: 'Combustível', titulo: TIPOS_DIVERGENCIA[d.tipo], assunto: exibirPlaca(d.veiculos.placa),
          link: '/abastecimentos?aba=divergencias', gravidade: 'vermelho', detalhe: `${formatarData(d.data_fim)} · ${d.detalhe}` });
      }
    })());
    consultas.push((async () => {
      const { data, error } = await supabase.from('vw_leituras_km').select('id, data, km, origem, alerta, veiculo_id')
        .not('alerta', 'is', null).order('data', { ascending: false }).limit(200);
      if (error) throw error;
      if (!data?.length) return;
      const { data: vs } = await supabase.from('veiculos').select('id, placa').in('id', [...new Set(data.map((l) => l.veiculo_id))]);
      const placa = Object.fromEntries((vs ?? []).map((v) => [v.id, v.placa]));
      for (const l of data) {
        lista.push({ chave: `km-${l.id}`, grupo: 'Quilometragem', titulo: `Km inconsistente: ${l.alerta}`, assunto: exibirPlaca(placa[l.veiculo_id] ?? ''),
          link: `/veiculos/${l.veiculo_id}`, gravidade: 'amarelo', detalhe: `${formatarData(l.data)} · ${formatarKm(l.km)} · ${ORIGENS_LEITURA[l.origem]}` });
      }
    })());
    consultas.push((async () => {
      const { data, error } = await supabase.from('vw_apolices_situacao').select('id, numero, seguradora, vigencia_fim, dias_restantes, sinaleiro, observacao_situacao, veiculos')
        .eq('status', 'vigente');
      if (error) throw error;
      for (const a of data ?? []) {
        if (a.sinaleiro === 'verde') continue;
        const titulo = a.sinaleiro === 'cinza' ? 'Apólice com PDF aguardando conferência'
          : a.sinaleiro === 'vermelho' ? (a.dias_restantes < 0 ? 'Seguro vencido' : 'Seguro vence hoje') : 'Seguro próximo do vencimento';
        lista.push({ chave: `seg-${a.id}`, grupo: 'Seguros', titulo, assunto: `${a.seguradora} · apólice ${a.numero}`, link: `/seguros/${a.id}`,
          gravidade: a.sinaleiro === 'vermelho' || a.sinaleiro === 'laranja' ? 'vermelho' : 'amarelo',
          detalhe: `Término ${formatarData(a.vigencia_fim)}${a.dias_restantes > 0 ? ` · faltam ${a.dias_restantes} dia(s)` : ''} · ${a.veiculos} veículo(s)` });
      }
      if ((data ?? []).length) {
        const { data: sem, error: e2 } = await supabase.from('vw_veiculos_seguro').select('veiculo_id, placa').is('apolice_id', null);
        if (e2) throw e2;
        for (const v of sem ?? []) {
          lista.push({ chave: `semseg-${v.veiculo_id}`, grupo: 'Seguros', titulo: 'Veículo sem seguro vigente registrado', assunto: exibirPlaca(v.placa),
            link: '/seguros?aba=veiculos', gravidade: 'amarelo', detalhe: 'Nenhuma apólice veicular vigente vinculada a esta placa' });
        }
      }
    })());
  }

  consultas.push((async () => {
    const { data, error } = await supabase.from('vw_oleo_situacao').select('veiculo_id, placa, sinaleiro, proxima_km, proxima_data, km_restante, dias_restantes')
      .in('sinaleiro', ['vermelho', 'amarelo']);
    if (error) throw error;
    for (const o of data ?? []) {
      const partes = [o.km_restante != null && (o.km_restante <= 0 ? `passou ${formatarKm(-o.km_restante)}` : `faltam ${formatarKm(o.km_restante)}`),
        o.dias_restantes != null && (o.dias_restantes < 0 ? `vencida há ${-o.dias_restantes} dia(s)` : `${o.dias_restantes} dia(s)`)].filter(Boolean);
      lista.push({ chave: `oleo-${o.veiculo_id}`, grupo: 'Troca de óleo', titulo: o.sinaleiro === 'vermelho' ? 'Troca de óleo vencida' : 'Troca de óleo próxima',
        assunto: exibirPlaca(o.placa), link: '/troca-de-oleo', gravidade: o.sinaleiro, detalhe: partes.join(' · ') });
    }
  })());
  consultas.push((async () => {
    const { data, error } = await supabase.from('vw_manutencoes_alertas').select('id, numero, placa, categoria, data_prevista, km_previsto, situacao');
    if (error) throw error;
    for (const m of data ?? []) {
      lista.push({ chave: `man-${m.id}`, grupo: 'Manutenção', titulo: m.situacao === 'vencida' ? 'Manutenção vencida' : 'Manutenção próxima',
        assunto: exibirPlaca(m.placa), link: '/manutencoes', gravidade: m.situacao === 'vencida' ? 'vermelho' : 'amarelo',
        detalhe: `Nº ${m.numero} · ${CATEGORIAS_MANUTENCAO[m.categoria]}${m.data_prevista ? ` · prevista ${formatarData(m.data_prevista)}` : ''}${m.km_previsto != null ? ` · ${formatarKm(m.km_previsto)}` : ''}` });
    }
  })());

  consultas.push((async () => {
    const { data, error } = await supabase.from('manutencoes').select('id, numero, categoria, prioridade, status, data_identificacao, veiculos(placa)')
      .in('status', ['pendente', 'em_analise']).order('data_identificacao').limit(200);
    if (error) throw error;
    for (const m of (data ?? []) as unknown as { id: string; numero: number; categoria: string; prioridade: string; status: string; data_identificacao: string; veiculos: { placa: string } }[]) {
      lista.push({ chave: `manpend-${m.id}`, grupo: 'Manutenção', titulo: 'Manutenção pendente', assunto: exibirPlaca(m.veiculos.placa), link: '/manutencoes',
        gravidade: m.prioridade === 'critica' || m.prioridade === 'alta' ? 'vermelho' : 'amarelo',
        detalhe: `Nº ${m.numero} · ${CATEGORIAS_MANUTENCAO[m.categoria]} · desde ${formatarData(m.data_identificacao)}${m.status === 'em_analise' ? ' · em análise' : ''}` });
    }
  })());
  if (suporte) {
    consultas.push((async () => {
      const { data, error } = await supabase.rpc('uso_armazenamento');
      if (error) throw error;
      const u = (data as { banco_bytes: number; arquivos_bytes: number; banco_limite_bytes: number; arquivos_limite_bytes: number }[] | null)?.[0];
      if (!u) return;
      for (const [nome, usado, limite] of [['Banco de dados', u.banco_bytes, u.banco_limite_bytes], ['Arquivos (fotos e PDFs)', u.arquivos_bytes, u.arquivos_limite_bytes]] as const) {
        const pct = limite > 0 ? (Number(usado) / Number(limite)) * 100 : 0;
        if (pct < 80) continue;
        lista.push({ chave: `armaz-${nome}`, grupo: 'Armazenamento', titulo: 'Limite de armazenamento próximo', assunto: nome, link: '/configuracoes',
          gravidade: pct >= 90 ? 'vermelho' : 'amarelo', detalhe: `${formatarDecimal(pct, 0)}% do plano gratuito em uso` });
      }
    })());
  }

  // Checklist: pendências aguardando análise e placas sem checklist (semana passada; a atual a partir de sexta-feira)
  consultas.push((async () => {
    const { data, error } = await supabase.from('pendencias').select('id, numero, item_descricao, critico, ultima_ocorrencia, ocorrencias, veiculos(placa)')
      .eq('status', 'aguardando_analise').order('ultima_ocorrencia', { ascending: false }).limit(200);
    if (error) throw error;
    for (const p of (data ?? []) as unknown as { id: string; numero: number; item_descricao: string; critico: boolean; ultima_ocorrencia: string; ocorrencias: number; veiculos: { placa: string } }[]) {
      lista.push({ chave: `pend-${p.id}`, grupo: 'Checklist', titulo: p.critico ? 'Item crítico no checklist' : 'Item não conforme no checklist',
        assunto: exibirPlaca(p.veiculos.placa), link: '/checklists?aba=pendencias', gravidade: p.critico ? 'vermelho' : 'amarelo',
        detalhe: `${p.item_descricao} · ${formatarData(p.ultima_ocorrencia)}${p.ocorrencias > 1 ? ` · ${p.ocorrencias} ocorrências` : ''}` });
    }
  })());
  consultas.push((async () => {
    const hoje = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) + 'T12:00:00Z');
    const diaSemana = (hoje.getUTCDay() + 6) % 7; // 0 = segunda
    const segunda = new Date(hoje); segunda.setUTCDate(hoje.getUTCDate() - diaSemana);
    const anterior = new Date(segunda); anterior.setUTCDate(segunda.getUTCDate() - 7);
    const semanas: [string, 'vermelho' | 'amarelo', string][] = [[anterior.toISOString().slice(0, 10), 'vermelho', 'Checklist da semana passada não enviado']];
    if (diaSemana >= 4) semanas.push([segunda.toISOString().slice(0, 10), 'amarelo', 'Checklist desta semana ainda não enviado']);
    for (const [semana, gravidade, titulo] of semanas) {
      const { data, error } = await supabase.rpc('checklist_semana', { p_semana: semana });
      if (error) throw error;
      for (const l of (data ?? []) as { veiculo_id: string; placa: string; sinaleiro: string }[]) {
        if (l.sinaleiro !== 'cinza') continue;
        lista.push({ chave: `chk-${semana}-${l.veiculo_id}`, grupo: 'Checklist', titulo, assunto: exibirPlaca(l.placa),
          link: '/checklists', gravidade, detalhe: `Semana de ${formatarData(semana)}` });
      }
    }
  })());

  await Promise.all(consultas);
  return lista.sort((a, b) => (a.gravidade === b.gravidade ? a.grupo.localeCompare(b.grupo) : a.gravidade === 'vermelho' ? -1 : 1));
}

// ---------------------------------------------------------------------------
// Lidos / não lidos (marca de cada usuário, gravada no banco em alertas_lidos)
// O alerta volta a aparecer como novo quando o texto muda (nova data, nova ocorrência etc.).
export const assinaturaAlerta = (a: Alerta) => `${a.titulo}|${a.assunto}|${a.detalhe}`.slice(0, 600);
const EVENTO_LIDOS = 'nuzda-alertas-lidos';

export async function marcarAlertas(alertas: Alerta[], lido: boolean) {
  if (!alertas.length) return;
  if (lido) {
    const { error } = await supabase.from('alertas_lidos')
      .upsert(alertas.map((a) => ({ chave: a.chave.slice(0, 200), assinatura: assinaturaAlerta(a), lido_em: new Date().toISOString() })),
        { onConflict: 'usuario_id,chave' });
    if (error) throw error;
  } else {
    const { error } = await supabase.from('alertas_lidos').delete().in('chave', alertas.map((a) => a.chave.slice(0, 200)));
    if (error) throw error;
  }
  window.dispatchEvent(new Event(EVENTO_LIDOS));
}

/** Alertas com a marca de lido de quem está usando (o banco só devolve as marcas da própria pessoa). */
export function useAlertas() {
  const { pode, suporte } = useAuth();
  const gestao = pode('administradora', 'gestor');
  const [lista, setLista] = useState<Alerta[] | null>(null);
  const [lidas, setLidas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState('');
  const carregar = useCallback(async () => {
    try {
      const [alertas, marcas] = await Promise.all([buscarAlertas(gestao, suporte), supabase.from('alertas_lidos').select('chave, assinatura')]);
      if (marcas.error) throw marcas.error;
      const m = new Map((marcas.data ?? []).map((x) => [x.chave as string, x.assinatura as string]));
      setLidas(new Set(alertas.filter((a) => m.get(a.chave.slice(0, 200)) === assinaturaAlerta(a)).map((a) => a.chave)));
      setLista(alertas);
      setErro('');
    } catch (e) { setErro(mensagemErro(e)); }
  }, [gestao, suporte]);
  useEffect(() => {
    carregar();
    const f = () => { carregar(); };
    window.addEventListener(EVENTO_LIDOS, f);
    return () => window.removeEventListener(EVENTO_LIDOS, f);
  }, [carregar]);
  const naoLidas = (lista ?? []).filter((a) => !lidas.has(a.chave));
  return { lista, lidas, naoLidas, erro, recarregar: carregar };
}

export function Alertas() {
  const { lista, lidas, naoLidas, erro } = useAlertas();
  const notificar = useNotificar();
  const [grupo, setGrupo] = useState('');
  const [prioridade, setPrioridade] = useState('');
  const [placa, setPlaca] = useState('');
  const [situacao, setSituacao] = useState('');
  const grupos = [...new Set((lista ?? []).map((a) => a.grupo))].sort();
  const busca = placa.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const exibidos = (lista ?? []).filter((a) => (!grupo || a.grupo === grupo) && (!prioridade || a.gravidade === prioridade)
    && (!busca || a.assunto.toUpperCase().replace(/[^A-Z0-9]/g, '').includes(busca))
    && (!situacao || (situacao === 'lidos') === lidas.has(a.chave)));

  async function marcar(alertas: Alerta[], lido: boolean) {
    try { await marcarAlertas(alertas, lido); } catch (e) { notificar('erro', mensagemErro(e)); }
  }

  return (
    <>
      <CabecalhoPagina titulo="Central de alertas e pendências" subtitulo="Calculados na hora a partir dos cadastros e lançamentos"
        icone={<Bell className="h-5 w-5" />} cor="#DC2626" />
      <div className="mb-4"><Aviso>Mostra CNH, troca de óleo, manutenções programadas, divergências de combustível aguardando análise, quilometragens inconsistentes, pendências do checklist aguardando análise e placas sem checklist (semana passada; a semana atual a partir de sexta-feira) e seguros (vencimento, PDF aguardando conferência e veículos sem seguro vigente), manutenções pendentes e, para o suporte técnico, limite de armazenamento.
        Marcar como lido só tira o alerta do número do sino para você; ele volta como novo se a situação mudar e só some de vez quando o problema for resolvido.</Aviso></div>
      {lista && (
        <div className="cartao nao-imprimir mb-3 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Campo rotulo="Categoria">
            <select className="campo" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
              <option value="">Todas ({lista.length})</option>
              {grupos.map((g) => <option key={g} value={g}>{g} ({lista.filter((a) => a.grupo === g).length})</option>)}
            </select>
          </Campo>
          <Campo rotulo="Prioridade">
            <select className="campo" value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
              <option value="">Todas</option><option value="vermelho">Urgente</option><option value="amarelo">Atenção</option>
            </select>
          </Campo>
          <Campo rotulo="Placa ou nome">
            <input className="campo" value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Ex.: ABC1D23" />
          </Campo>
          <Campo rotulo="Situação">
            <select className="campo" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Todos</option><option value="nao_lidos">Não lidos ({naoLidas.length})</option><option value="lidos">Lidos</option>
            </select>
          </Campo>
          <div className="flex items-end">
            <Botao variante="secundario" icone={<CheckCheck className="h-4 w-4" />} disabled={!exibidos.some((a) => !lidas.has(a.chave))}
              onClick={() => marcar(exibidos.filter((a) => !lidas.has(a.chave)), true)}>Marcar todos como lidos</Botao>
          </div>
        </div>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Situação</th><th>Alerta</th><th>Placa / motorista</th><th>Detalhe</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {exibidos.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">{lista.length ? 'Nenhum alerta com esses filtros.' : 'Nenhum alerta no momento.'}</td></tr>}
              {exibidos.map((a) => {
                const lido = lidas.has(a.chave);
                return (
                  <tr key={a.chave} className={lido ? 'opacity-60' : ''}>
                    <td><Selo cor={a.gravidade}>{a.gravidade === 'vermelho' ? 'Urgente' : 'Atenção'}</Selo>
                      {lido && <div className="mt-1 text-xs text-slate-500">Lido</div>}</td>
                    <td><div className={lido ? '' : 'font-semibold'}>{a.titulo}</div><div className="text-xs text-slate-500">{a.grupo}</div></td>
                    <td><Link className="font-medium text-nuzda-700 hover:underline" to={a.link}>{a.assunto}</Link></td>
                    <td className="text-sm text-slate-600">{a.detalhe}</td>
                    <td className="nao-imprimir whitespace-nowrap text-right">
                      {lido
                        ? <Botao variante="secundario" icone={<Undo2 className="h-4 w-4" />} onClick={() => marcar([a], false)}>Marcar como não lido</Botao>
                        : <Botao variante="secundario" icone={<Check className="h-4 w-4" />} onClick={() => marcar([a], true)}>Marcar como lido</Botao>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
