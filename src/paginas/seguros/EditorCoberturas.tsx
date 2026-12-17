// Grade de coberturas de um veículo (na apólice ou na proposta): situação, limite e franquia.
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { decimalParaCampo, formatarMoeda, lerDecimal } from '../../lib/formatos';
import { COBERTURAS, ORDEM_COBERTURAS, SITUACAO_COBERTURA } from '../../lib/seguros';
import { Aviso, Botao, Carregando } from '../../componentes/ui';
import { useNotificar } from '../../componentes/notificacoes';

interface Linha { id: string; cobertura: string; descricao: string | null; situacao: string; limite: number | null; franquia: number | null; versao: number }
interface Edicao { situacao: string; limite: string; franquia: string }

export function EditorCoberturas({ tabela, filtro, novo, somenteLeitura, aoMudar }: {
  tabela: 'apolice_coberturas' | 'proposta_coberturas'; filtro: Record<string, string>; novo: Record<string, string>;
  somenteLeitura?: boolean; aoMudar?: () => void;
}) {
  const notificar = useNotificar();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [edicao, setEdicao] = useState<Record<string, Edicao>>({});
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [outra, setOutra] = useState('');
  const chave = JSON.stringify(filtro);

  const carregar = useCallback(async () => {
    let q = supabase.from(tabela).select('id, cobertura, descricao, situacao, limite, franquia, versao');
    for (const [k, v] of Object.entries(JSON.parse(chave) as Record<string, string>)) q = q.eq(k, v);
    if (tabela === 'apolice_coberturas') q = q.eq('ativo', true);
    const { data, error } = await q;
    if (error) { setErro(mensagemErro(error)); return; }
    const lista = ((data ?? []) as Linha[]).sort((a, b) => ORDEM_COBERTURAS.indexOf(a.cobertura) - ORDEM_COBERTURAS.indexOf(b.cobertura));
    setLinhas(lista);
    setEdicao(Object.fromEntries(lista.map((l) => [l.id, { situacao: l.situacao, limite: decimalParaCampo(l.limite), franquia: decimalParaCampo(l.franquia) }])));
  }, [tabela, chave]);
  useEffect(() => { carregar(); }, [carregar]);

  const alteradas = (linhas ?? []).filter((l) => {
    const e = edicao[l.id];
    return e && (e.situacao !== l.situacao || e.limite !== decimalParaCampo(l.limite) || e.franquia !== decimalParaCampo(l.franquia));
  });

  async function salvar() {
    setErro('');
    for (const l of alteradas) {
      const e = edicao[l.id];
      const limite = e.situacao === 'contratada' ? lerDecimal(e.limite) : null;
      const franquia = e.situacao === 'contratada' ? lerDecimal(e.franquia) : null;
      if (Number.isNaN(limite) || Number.isNaN(franquia) || (limite ?? 0) < 0 || (franquia ?? 0) < 0) {
        setErro(`Valor inválido em ${COBERTURAS[l.cobertura]}${l.descricao ? ` (${l.descricao})` : ''}.`); return;
      }
    }
    setSalvando(true);
    for (const l of alteradas) {
      const e = edicao[l.id];
      const contratada = e.situacao === 'contratada';
      const { data, error } = await supabase.from(tabela)
        .update({ situacao: e.situacao, limite: contratada ? lerDecimal(e.limite) : null, franquia: contratada ? lerDecimal(e.franquia) : null })
        .eq('id', l.id).eq('versao', l.versao).select('id');
      if (error || !data?.length) {
        setSalvando(false);
        setErro(error ? mensagemErro(error) : 'Outra pessoa alterou estas coberturas. Recarregue a página.');
        carregar(); return;
      }
    }
    setSalvando(false);
    notificar('sucesso', 'Coberturas salvas.');
    carregar(); aoMudar?.();
  }

  async function incluirOutra() {
    if (outra.trim().length < 3) { setErro('Descreva a outra cobertura (mínimo 3 caracteres).'); return; }
    const { error } = await supabase.from(tabela).insert({ ...novo, cobertura: 'outra', descricao: outra.trim() });
    if (error) { setErro(mensagemErro(error)); return; }
    setOutra(''); carregar();
  }

  if (!linhas) return erro ? <Aviso tipo="erro">{erro}</Aviso> : <Carregando />;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead><tr><th>Cobertura</th><th>Situação</th><th className="text-right">Limite (R$)</th><th className="text-right">Franquia (R$)</th></tr></thead>
          <tbody>
            {linhas.map((l) => {
              const e = edicao[l.id];
              const nome = l.cobertura === 'outra' ? l.descricao ?? 'Outra' : COBERTURAS[l.cobertura];
              const contratada = e?.situacao === 'contratada';
              return (
                <tr key={l.id}>
                  <td className="font-medium text-slate-800">{nome}</td>
                  <td>{somenteLeitura ? SITUACAO_COBERTURA[l.situacao] : (
                    <select className="campo py-1" aria-label={`Situação: ${nome}`} value={e.situacao}
                      onChange={(ev) => setEdicao({ ...edicao, [l.id]: { ...e, situacao: ev.target.value } })}>
                      {Object.entries(SITUACAO_COBERTURA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                    </select>)}</td>
                  <td className="text-right">{somenteLeitura ? (l.limite != null ? formatarMoeda(l.limite) : '—') : (
                    <input className="campo w-32 py-1 text-right" inputMode="decimal" aria-label={`Limite: ${nome}`} disabled={!contratada}
                      value={contratada ? e.limite : ''} onChange={(ev) => setEdicao({ ...edicao, [l.id]: { ...e, limite: ev.target.value } })} />)}</td>
                  <td className="text-right">{somenteLeitura ? (l.franquia != null ? formatarMoeda(l.franquia) : '—') : (
                    <input className="campo w-28 py-1 text-right" inputMode="decimal" aria-label={`Franquia: ${nome}`} disabled={!contratada}
                      value={contratada ? e.franquia : ''} onChange={(ev) => setEdicao({ ...edicao, [l.id]: { ...e, franquia: ev.target.value } })} />)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      {!somenteLeitura && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input className="campo w-56 py-1.5" placeholder="Outra cobertura (descrição)" aria-label="Descrição da outra cobertura" maxLength={200}
              value={outra} onChange={(e) => setOutra(e.target.value)} />
            <Botao variante="secundario" className="px-3 py-1.5" icone={<Plus className="h-4 w-4" />} onClick={incluirOutra}>Incluir</Botao>
          </div>
          <Botao carregando={salvando} disabled={!alteradas.length} onClick={salvar}>
            Salvar coberturas{alteradas.length ? ` (${alteradas.length})` : ''}</Botao>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">Marque como contratada só o que estiver na apólice. “Não informada” significa que ainda não foi conferido.</p>
    </div>
  );
}
