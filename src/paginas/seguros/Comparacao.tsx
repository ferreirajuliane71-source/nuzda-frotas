// Comparação lado a lado: apólice atual × proposta de renovação.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Copy, ExternalLink, FileSpreadsheet, GitCompare, Pencil, Printer, RefreshCw, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { linkArquivo } from '../../lib/fotos';
import { baixarXlsx } from '../../lib/relatorio';
import { formatarData, formatarDecimal, formatarKm, formatarMoeda } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import {
  COBERTURAS, FORMAS_PAGAMENTO, ORDEM_COBERTURAS, SITUACAO_COBERTURA, STATUS_PROPOSTA, TEXTO_RESULTADO,
  compararCobertura, variacao, type CoberturaComparavel, type ResultadoComparacao,
} from '../../lib/seguros';
import { Aviso, Botao, CabecalhoPagina, Carregando, Selo } from '../../componentes/ui';
import { ModalJustificativa } from '../../componentes/ModalJustificativa';
import { useNotificar } from '../../componentes/notificacoes';
import { FormApolice, type Apolice } from './FormApolice';
import { FormProposta, type Proposta } from './FormProposta';
import { EditorCoberturas } from './EditorCoberturas';

interface Cob extends CoberturaComparavel { id: string; cobertura: string; descricao: string | null; versao: number }
interface VeiculoAtual { id: string; veiculo_id: string; guincho_km: number | null; valor_segurado: number | null; veiculos: { placa: string; marca: string; modelo: string } }
interface CobProposta extends Cob { veiculo_id: string; contemplado: boolean }

const COR_RESULTADO: Record<ResultadoComparacao, 'verde' | 'amarelo' | 'laranja' | 'vermelho' | 'cinza' | 'azul'> = {
  mantida: 'cinza', ampliada: 'verde', incluida: 'verde', reduzida: 'laranja', excluida: 'vermelho', alterada: 'amarelo',
  nao_confirmada: 'amarelo', sem_cobertura: 'cinza',
};
const chaveCob = (c: { cobertura: string; descricao: string | null }) => c.cobertura === 'outra' ? `outra:${(c.descricao ?? '').toLowerCase()}` : c.cobertura;
const nomeCob = (c: { cobertura: string; descricao: string | null }) => c.cobertura === 'outra' ? c.descricao ?? 'Outra' : COBERTURAS[c.cobertura];
const descrever = (c?: CoberturaComparavel) => !c ? 'Não informada' : c.situacao !== 'contratada' ? SITUACAO_COBERTURA[c.situacao]
  : ['Contratada', c.limite != null ? `limite ${formatarMoeda(c.limite)}` : null, c.franquia != null ? `franquia ${formatarMoeda(c.franquia)}` : null].filter(Boolean).join(' · ');

export function Comparacao() {
  const { id, pid } = useParams();
  const navegar = useNavigate();
  const notificar = useNotificar();
  const [a, setA] = useState<Apolice | null>(null);
  const [p, setP] = useState<Proposta | null>(null);
  const [veiculos, setVeiculos] = useState<VeiculoAtual[]>([]);
  const [atuais, setAtuais] = useState<Record<string, Cob[]>>({});
  const [propostas, setPropostas] = useState<CobProposta[]>([]);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [modal, setModal] = useState<'corrigir' | 'renovar' | 'recusar' | null>(null);

  const carregar = useCallback(async () => {
    const [ap, pr, v, pc] = await Promise.all([
      supabase.from('apolices').select('*').eq('id', id!).maybeSingle(),
      supabase.from('propostas_seguro').select('*').eq('id', pid!).eq('apolice_id', id!).maybeSingle(),
      supabase.from('apolice_veiculos').select('id, veiculo_id, guincho_km, valor_segurado, veiculos(placa, marca, modelo)').eq('apolice_id', id!).eq('ativo', true),
      supabase.from('proposta_coberturas').select('id, veiculo_id, cobertura, descricao, situacao, limite, franquia, contemplado, versao').eq('proposta_id', pid!),
    ]);
    const falha = [ap, pr, v, pc].find((r) => r.error);
    if (falha?.error) { setErro(mensagemErro(falha.error)); return; }
    if (!ap.data || !pr.data) { setErro('Proposta não encontrada.'); return; }
    const lista = ((v.data ?? []) as unknown as VeiculoAtual[]).sort((x, y) => x.veiculos.placa.localeCompare(y.veiculos.placa));
    const cobs = lista.length ? await supabase.from('apolice_coberturas').select('id, apolice_veiculo_id, cobertura, descricao, situacao, limite, franquia, versao')
      .in('apolice_veiculo_id', lista.map((x) => x.id)).eq('ativo', true) : { data: [], error: null };
    if (cobs.error) { setErro(mensagemErro(cobs.error)); return; }
    const porVeiculo: Record<string, Cob[]> = {};
    for (const x of lista) porVeiculo[x.veiculo_id] = (cobs.data ?? []).filter((c) => c.apolice_veiculo_id === x.id) as Cob[];
    setA(ap.data as Apolice); setP(pr.data as Proposta); setVeiculos(lista); setAtuais(porVeiculo); setPropostas((pc.data ?? []) as CobProposta[]);
  }, [id, pid]);
  useEffect(() => { carregar(); }, [carregar]);

  const linhas = useMemo(() => veiculos.map((v) => {
    const atual = atuais[v.veiculo_id] ?? [];
    const prop = propostas.filter((x) => x.veiculo_id === v.veiculo_id);
    const contemplado = prop.length === 0 || prop.some((x) => x.contemplado);
    const chaves = [...new Set([...atual.map(chaveCob), ...prop.map(chaveCob)])]
      .sort((x, y) => ORDEM_COBERTURAS.indexOf(x.split(':')[0]) - ORDEM_COBERTURAS.indexOf(y.split(':')[0]));
    const itens = chaves.map((k) => {
      const ca = atual.find((c) => chaveCob(c) === k), cp = prop.find((c) => chaveCob(c) === k);
      const resultado: ResultadoComparacao = !contemplado ? (ca?.situacao === 'contratada' ? 'excluida' : ca?.situacao === 'nao_contratada' ? 'sem_cobertura' : 'nao_confirmada') : compararCobertura(ca, cp);
      return { chave: k, nome: nomeCob((ca ?? cp)!), atual: ca, proposta: contemplado ? cp : undefined, resultado };
    });
    return { v, contemplado, itens };
  }), [veiculos, atuais, propostas]);

  const resumo = useMemo(() => {
    const r: Partial<Record<ResultadoComparacao, number>> = {};
    for (const l of linhas) for (const i of l.itens) r[i.resultado] = (r[i.resultado] ?? 0) + 1;
    return r;
  }, [linhas]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!a || !p) return <Carregando />;
  const emAnalise = p.status === 'em_analise' && a.status === 'vigente';
  const dPremio = variacao(a.premio_total, p.premio_total);
  const dSegurado = variacao(a.valor_segurado, p.valor_segurado);
  const contemplados = linhas.filter((l) => l.contemplado).length;
  const guinchoAtual = veiculos.map((v) => v.guincho_km).filter((x): x is number => x != null);

  const gerais: [string, ReactNode, ReactNode, ReactNode?][] = [
    ['Seguradora', a.seguradora, p.seguradora],
    ['Corretora', a.corretora ?? '—', p.corretora ?? '—'],
    ['Vigência', `${formatarData(a.vigencia_inicio)} a ${formatarData(a.vigencia_fim)}`, p.vigencia_inicio ? `${formatarData(p.vigencia_inicio)} a ${formatarData(p.vigencia_fim)}` : 'Não informada'],
    ['Veículos contemplados', veiculos.length, contemplados, contemplados < veiculos.length ? <span className="text-red-500">{veiculos.length - contemplados} a menos</span> : null],
    ['Prêmio total', formatarMoeda(a.premio_total), p.premio_total != null ? formatarMoeda(p.premio_total) : 'Não informado', textoVariacao(dPremio, true)],
    ['Valor segurado', a.valor_segurado != null ? formatarMoeda(a.valor_segurado) : '—', p.valor_segurado != null ? formatarMoeda(p.valor_segurado) : 'Não informado', textoVariacao(dSegurado, false)],
    ['Pagamento', a.forma_pagamento ? `${FORMAS_PAGAMENTO[a.forma_pagamento]} · ${a.parcelas}x` : `${a.parcelas}x`,
      p.forma_pagamento || p.parcelas ? `${p.forma_pagamento ? FORMAS_PAGAMENTO[p.forma_pagamento] : ''}${p.parcelas ? ` · ${p.parcelas}x` : ''}` : 'Não informado'],
    ['Assistência 24 horas', 'Ver coberturas por veículo', p.assistencia ?? 'Não informada'],
    ['Guincho', guinchoAtual.length ? `${[...new Set(guinchoAtual)].map((k) => formatarKm(k)).join(' / ')}` : 'Ver coberturas', p.guincho ?? 'Não informado'],
    ['Restrições', '—', p.restricoes ?? 'Não informadas'],
    ['Exclusões', '—', p.exclusoes ?? 'Não informadas'],
  ];

  function exportar() {
    const csv: { grupo: string; item: string; atual: string; proposta: string; resultado: string }[] = [
      ...gerais.map(([item, at, pr]) => ({ grupo: 'Dados gerais', item, atual: String(at), proposta: String(pr), resultado: '' })),
      ...linhas.flatMap((l) => l.itens.map((i) => ({ grupo: exibirPlaca(l.v.veiculos.placa), item: i.nome, atual: descrever(i.atual),
        proposta: l.contemplado ? descrever(i.proposta) : 'Veículo não contemplado', resultado: TEXTO_RESULTADO[i.resultado] }))),
    ];
    baixarXlsx({
      titulo: `Comparação: apólice ${a!.numero} x proposta ${p!.seguradora}`, nomeArquivo: `comparacao-apolice-${a!.numero}-${p!.seguradora}`,
      secoes: [{ colunas: [
        { titulo: 'Grupo', valor: (x: (typeof csv)[number]) => x.grupo }, { titulo: 'Item', valor: (x: (typeof csv)[number]) => x.item },
        { titulo: `Apólice atual (${a!.seguradora})`, valor: (x: (typeof csv)[number]) => x.atual },
        { titulo: `Proposta (${p!.seguradora})`, valor: (x: (typeof csv)[number]) => x.proposta },
        { titulo: 'Resultado', valor: (x: (typeof csv)[number]) => x.resultado },
      ], linhas: csv }],
    }).catch((e) => notificar('erro', (e as Error).message));
  }

  async function copiarDaAtual(veiculoId: string) {
    const alvo = propostas.filter((x) => x.veiculo_id === veiculoId && x.situacao === 'nao_informada');
    for (const c of alvo) {
      const origem = (atuais[veiculoId] ?? []).find((o) => chaveCob(o) === chaveCob(c));
      if (!origem || origem.situacao === 'nao_informada') continue;
      const { error } = await supabase.from('proposta_coberturas').update({ situacao: origem.situacao, limite: origem.limite, franquia: origem.franquia })
        .eq('id', c.id).eq('versao', c.versao);
      if (error) { notificar('erro', mensagemErro(error)); break; }
    }
    notificar('sucesso', 'Valores da apólice atual copiados para o que estava “não informada”. Ajuste o que mudou na proposta.');
    carregar();
  }

  async function contemplar(veiculoId: string, sim: boolean) {
    const { error } = await supabase.from('proposta_coberturas').update({ contemplado: sim }).eq('proposta_id', p!.id).eq('veiculo_id', veiculoId);
    if (error) notificar('erro', mensagemErro(error)); else carregar();
  }

  async function abrirPdf() {
    try { window.open(await linkArquivo('seguros', p!.caminho!), '_blank', 'noopener'); } catch (e) { notificar('erro', mensagemErro(e)); }
  }

  return (
    <>
      <Link to={`/seguros/${a.id}`} className="nao-imprimir mb-3 inline-flex items-center gap-1 text-sm text-nuzda-700 hover:text-nuzda-900"><ArrowLeft className="h-4 w-4" />Apólice {a.numero}</Link>
      <CabecalhoPagina titulo="Comparação de apólice e proposta" subtitulo={`Apólice ${a.numero} (${a.seguradora}) × proposta ${p.seguradora}`}
        icone={<GitCompare className="h-5 w-5" />} cor="#7C3AED"
        acoes={<div className="nao-imprimir flex flex-wrap gap-2">
          {p.caminho && <Botao variante="secundario" icone={<ExternalLink className="h-4 w-4" />} onClick={abrirPdf}>PDF da proposta</Botao>}
          <Botao variante="secundario" icone={<FileSpreadsheet className="h-4 w-4" />} onClick={exportar}>Excel</Botao>
          <Botao variante="secundario" icone={<Printer className="h-4 w-4" />} onClick={() => window.print()}>PDF / imprimir</Botao>
        </div>} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Selo cor={p.status === 'aceita' ? 'verde' : p.status === 'recusada' ? 'cinza' : 'amarelo'}>Proposta {STATUS_PROPOSTA[p.status].toLowerCase()}</Selo>
        {p.apolice_gerada_id && <Link className="text-sm text-nuzda-700 hover:underline" to={`/seguros/${p.apolice_gerada_id}`}>Ver apólice gerada</Link>}
        {emAnalise && <div className="nao-imprimir ml-auto flex flex-wrap gap-2">
          <Botao variante="secundario" icone={<Pencil className="h-4 w-4" />} onClick={() => setModal('corrigir')}>Corrigir proposta</Botao>
          <Botao variante="secundario" icone={<XCircle className="h-4 w-4" />} onClick={() => setModal('recusar')}>Recusar</Botao>
          <Botao icone={<RefreshCw className="h-4 w-4" />} onClick={() => setModal('renovar')}>Renovar com esta proposta</Botao>
        </div>}
      </div>

      <section className="cartao p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Dados gerais</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Item</th><th>Apólice atual</th><th>Proposta</th><th>Diferença</th></tr></thead>
            <tbody>
              {gerais.map(([item, at, pr, dif]) => (
                <tr key={item}><td className="font-medium text-slate-800">{item}</td><td className="whitespace-pre-wrap">{at}</td><td className="whitespace-pre-wrap">{pr}</td><td>{dif ?? ''}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cartao mt-5 p-5">
        <h2 className="mb-2 font-semibold text-slate-900">Resumo das coberturas</h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TEXTO_RESULTADO) as ResultadoComparacao[]).filter((k) => resumo[k]).map((k) => (
            <Selo key={k} cor={COR_RESULTADO[k]}>{TEXTO_RESULTADO[k]}: {resumo[k]}</Selo>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">“Não confirmada” = a informação não foi preenchida em um dos lados. Uma cobertura só aparece como excluída quando a proposta diz que ela não está contratada.</p>
      </section>

      {linhas.map((l) => (
        <section key={l.v.id} className="cartao mt-5 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">{exibirPlaca(l.v.veiculos.placa)} <span className="font-normal text-slate-500">{l.v.veiculos.marca} {l.v.veiculos.modelo}</span></h2>
            {emAnalise && <div className="nao-imprimir flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-sm text-slate-700">
                <input type="checkbox" checked={l.contemplado} onChange={(e) => contemplar(l.v.veiculo_id, e.target.checked)} />Proposta inclui este veículo</label>
              {l.contemplado && <>
                <Botao variante="secundario" className="px-3 py-1" icone={<Copy className="h-4 w-4" />} onClick={() => copiarDaAtual(l.v.veiculo_id)}>Copiar da apólice atual</Botao>
                <Botao variante={editando === l.v.veiculo_id ? 'primario' : 'secundario'} className="px-3 py-1" onClick={() => setEditando(editando === l.v.veiculo_id ? null : l.v.veiculo_id)}>
                  {editando === l.v.veiculo_id ? 'Fechar preenchimento' : 'Preencher coberturas da proposta'}</Botao>
              </>}
            </div>}
          </div>
          {editando === l.v.veiculo_id && emAnalise && (
            <div className="nao-imprimir mb-4 rounded-xl border border-nuzda-300 p-3">
              <EditorCoberturas tabela="proposta_coberturas" filtro={{ proposta_id: p.id, veiculo_id: l.v.veiculo_id }}
                novo={{ proposta_id: p.id, veiculo_id: l.v.veiculo_id }} aoMudar={carregar} />
            </div>
          )}
          {!l.contemplado && <div className="mb-3"><Aviso tipo="alerta">A proposta não inclui este veículo.</Aviso></div>}
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Cobertura</th><th>Apólice atual</th><th>Proposta</th><th>Resultado</th></tr></thead>
              <tbody>
                {l.itens.map((i) => (
                  <tr key={i.chave}>
                    <td className="font-medium text-slate-800">{i.nome}</td>
                    <td>{descrever(i.atual)}</td>
                    <td>{l.contemplado ? descrever(i.proposta) : '—'}</td>
                    <td><Selo cor={COR_RESULTADO[i.resultado]}>{TEXTO_RESULTADO[i.resultado]}</Selo>
                      {i.resultado !== 'mantida' && i.atual?.franquia != null && i.proposta?.franquia != null && i.atual.franquia !== i.proposta.franquia &&
                        <span className="ml-2 text-xs text-slate-500">franquia {i.proposta.franquia > i.atual.franquia ? '+' : ''}{formatarMoeda(i.proposta.franquia - i.atual.franquia)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {modal === 'corrigir' && <FormProposta apolice={a} atual={p} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); carregar(); }} />}
      {modal === 'renovar' && <FormApolice atual={a} renovar propostaId={p.id}
        sugestao={{ numero: '', seguradora: p.seguradora, corretora: p.corretora, vigencia_inicio: p.vigencia_inicio ?? undefined, vigencia_fim: p.vigencia_fim ?? undefined,
          premio_total: p.premio_total ?? undefined, forma_pagamento: p.forma_pagamento, parcelas: p.parcelas ?? undefined, valor_segurado: p.valor_segurado }}
        aoFechar={() => setModal(null)} aoSalvar={(novo) => { setModal(null); navegar(`/seguros/${novo}`); }} />}
      <ModalJustificativa titulo="Recusar proposta" aberto={modal === 'recusar'} aoFechar={() => setModal(null)} textoBotao="Recusar proposta" perigo
        aoConfirmar={async (j) => {
          const { data, error } = await supabase.from('propostas_seguro').update({ status: 'recusada', motivo_alteracao: j }).eq('id', p.id).eq('versao', p.versao).select('id');
          if (error) return mensagemErro(error);
          if (!data?.length) return 'Outra pessoa alterou esta proposta. Recarregue a página.';
          notificar('sucesso', 'Proposta recusada. Ela continua guardada.'); carregar(); return null;
        }} />
    </>
  );
}

function textoVariacao(d: { valor: number; pct: number | null } | null, menorMelhor: boolean): ReactNode {
  if (!d || d.valor === 0) return d ? 'Igual' : 'Não confirmado';
  const bom = menorMelhor ? d.valor < 0 : d.valor > 0;
  return <span className={bom ? 'text-green-600' : 'text-red-500'}>{d.valor > 0 ? 'Aumento' : 'Redução'} de {formatarMoeda(Math.abs(d.valor))}
    {d.pct != null && ` (${formatarDecimal(Math.abs(d.pct), 1)}%)`}</span>;
}
