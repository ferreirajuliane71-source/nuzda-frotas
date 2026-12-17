// Conferência do PDF da apólice: lê o texto (pdf.js, gratuito, no navegador), mostra o que achou com a página
// e só atualiza o cadastro com o que a pessoa marcar. Nada é substituído sozinho.
import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { linkArquivo } from '../../lib/fotos';
import { formatarData, formatarMoeda } from '../../lib/formatos';
import { exibirPlaca } from '../../lib/validacoes';
import { extrairDadosApolice, lerTextoPdf, type Achado, type DadosExtraidos } from '../../lib/seguros';
import { Aviso, Botao, Carregando, Modal } from '../../componentes/ui';
import { CampoMotivo } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';
import type { Apolice } from './FormApolice';

export interface ArquivoApolice { id: string; caminho: string; nome_original: string | null; status: string; versao: number; criado_em: string; conferido_em: string | null }

type CampoApolice = 'numero' | 'seguradora' | 'corretora' | 'vigencia_inicio' | 'vigencia_fim' | 'premio_total';
const CAMPOS: [CampoApolice, string, keyof DadosExtraidos][] = [
  ['numero', 'Número da apólice', 'numero'], ['seguradora', 'Seguradora', 'seguradora'], ['corretora', 'Corretora', 'corretora'],
  ['vigencia_inicio', 'Início da vigência', 'vigenciaInicio'], ['vigencia_fim', 'Término da vigência', 'vigenciaFim'], ['premio_total', 'Prêmio total', 'premio'],
];
const mostrar = (campo: CampoApolice, v: unknown) => v == null || v === '' ? '—'
  : campo === 'premio_total' ? formatarMoeda(Number(v)) : campo.startsWith('vigencia') ? formatarData(String(v)) : String(v);

export function Conferencia({ apolice, arquivo, veiculosVinculados, aoFechar, aoSalvar }: {
  apolice: Apolice; arquivo: ArquivoApolice; veiculosVinculados: string[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  const notificar = useNotificar();
  const [dados, setDados] = useState<DadosExtraidos | null>(null);
  const [falhaLeitura, setFalhaLeitura] = useState('');
  const [usar, setUsar] = useState<Record<string, boolean>>({});
  const [frota, setFrota] = useState<{ id: string; placa: string }[]>([]);
  const [vincular, setVincular] = useState<Record<string, boolean>>({});
  const [descartando, setDescartando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const pendente = arquivo.status === 'em_conferencia';

  useEffect(() => {
    (async () => {
      const v = await supabase.from('veiculos').select('id, placa').neq('status', 'inativo');
      setFrota(v.data ?? []);
      try {
        const url = await linkArquivo('seguros', arquivo.caminho);
        const r = await fetch(url);
        if (!r.ok) throw new Error('download');
        const d = extrairDadosApolice(await lerTextoPdf(await r.blob()));
        setDados(d);
        if (!d.textoEncontrado) setFalhaLeitura('O PDF não tem texto legível (provavelmente é escaneado). Confira o documento e preencha o cadastro à mão.');
      } catch {
        setFalhaLeitura('Não foi possível ler o texto deste PDF. Confira o documento e preencha o cadastro à mão.');
        setDados({ placas: [], franquias: [], valores: [], textoEncontrado: false });
      }
    })();
  }, [arquivo.caminho]);

  const achado = (k: keyof DadosExtraidos) => (dados?.[k] as Achado<string | number> | undefined);
  const placasFrota = (dados?.placas ?? []).map((p) => ({ ...p, veiculo: frota.find((v) => v.placa === p.valor) }));

  async function abrir() {
    try { window.open(await linkArquivo('seguros', arquivo.caminho), '_blank', 'noopener'); }
    catch (e) { notificar('erro', mensagemErro(e)); }
  }

  async function confirmar() {
    setErro(''); setSalvando(true);
    const mudancas: Record<string, unknown> = {};
    for (const [campo, , k] of CAMPOS) {
      const a = achado(k);
      if (usar[campo] && a && String(a.valor) !== String(apolice[campo] ?? '')) mudancas[campo] = a.valor;
    }
    if (Object.keys(mudancas).length) {
      const { data, error } = await supabase.from('apolices')
        .update({ ...mudancas, motivo_alteracao: `Conferência do PDF ${arquivo.nome_original ?? ''}`.trim() })
        .eq('id', apolice.id).eq('versao', apolice.versao).select('id');
      if (error || !data?.length) { setSalvando(false); setErro(error ? mensagemErro(error) : 'A apólice foi alterada por outra pessoa. Recarregue.'); return; }
    }
    const novos = placasFrota.filter((p) => p.veiculo && vincular[p.valor] && !veiculosVinculados.includes(p.veiculo.id));
    if (novos.length) {
      const { error } = await supabase.from('apolice_veiculos').insert(novos.map((p) => ({ apolice_id: apolice.id, veiculo_id: p.veiculo!.id })));
      if (error) { setSalvando(false); setErro(mensagemErro(error)); return; }
    }
    const { error } = await supabase.from('apolice_arquivos').update({ status: 'conferido' }).eq('id', arquivo.id).eq('versao', arquivo.versao);
    setSalvando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    notificar('sucesso', 'Conferência registrada.');
    aoSalvar();
  }

  async function descartar() {
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mínimo 5 caracteres).'); return; }
    setSalvando(true);
    const { error } = await supabase.from('apolice_arquivos').update({ status: 'descartado', motivo_alteracao: motivo.trim() })
      .eq('id', arquivo.id).eq('versao', arquivo.versao);
    setSalvando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    notificar('sucesso', 'Arquivo descartado. Ele continua no histórico.');
    aoSalvar();
  }

  return (
    <Modal titulo="Conferir PDF da apólice" aberto aoFechar={aoFechar} largura="max-w-3xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600">{arquivo.nome_original ?? 'Apólice em PDF'}</p>
          <Botao variante="secundario" className="px-3 py-1.5" icone={<ExternalLink className="h-4 w-4" />} onClick={abrir}>Abrir o PDF</Botao>
        </div>
        <Aviso>A leitura automática é só uma ajuda. Confira com o PDF aberto e marque o que deve atualizar o cadastro. O que não for marcado não muda.</Aviso>
        {!dados ? <Carregando texto="Lendo o PDF…" /> : (
          <>
            {falhaLeitura && <Aviso tipo="alerta">{falhaLeitura}</Aviso>}
            <div className="overflow-x-auto">
              <table className="tabela">
                <thead><tr><th>Informação</th><th>No cadastro</th><th>Encontrado no PDF</th><th>Página</th>{pendente && <th>Usar</th>}</tr></thead>
                <tbody>
                  {CAMPOS.map(([campo, rotulo, k]) => {
                    const a = achado(k);
                    const igual = a && String(a.valor) === String(apolice[campo] ?? '');
                    return (
                      <tr key={campo}>
                        <td className="font-medium text-slate-800">{rotulo}</td>
                        <td>{mostrar(campo, apolice[campo])}</td>
                        <td title={a?.trecho}>{a ? mostrar(campo, a.valor) : <span className="text-slate-400">Não encontrado</span>}
                          {igual && <span className="ml-2 text-xs text-green-600">igual</span>}</td>
                        <td>{a?.pagina ?? '—'}</td>
                        {pendente && <td>{a && !igual && <input type="checkbox" aria-label={`Usar ${rotulo} do PDF`} checked={!!usar[campo]}
                          onChange={(e) => setUsar({ ...usar, [campo]: e.target.checked })} />}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-bold text-slate-900">Placas encontradas ({placasFrota.length})</h4>
              {placasFrota.length === 0 ? <p className="text-sm text-slate-500">Nenhuma placa encontrada no texto.</p> : (
                <ul className="space-y-1 text-sm">
                  {placasFrota.map((p) => {
                    const ja = p.veiculo && veiculosVinculados.includes(p.veiculo.id);
                    return (
                      <li key={p.valor} className="flex flex-wrap items-center gap-2">
                        <b className="text-slate-900">{exibirPlaca(p.valor)}</b><span className="text-slate-500">página {p.pagina}</span>
                        {!p.veiculo ? <span className="text-amber-500">não está cadastrada na frota</span>
                          : ja ? <span className="text-green-600">já vinculada</span>
                          : pendente ? <label className="flex items-center gap-1 text-slate-700"><input type="checkbox" checked={!!vincular[p.valor]}
                              onChange={(e) => setVincular({ ...vincular, [p.valor]: e.target.checked })} />vincular a esta apólice</label>
                          : <span className="text-slate-500">não vinculada</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {(dados.franquias.length > 0 || dados.valores.length > 0) && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-slate-900">Franquias e valores encontrados (para conferir nas coberturas)</h4>
                <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-slate-600">
                  {[...dados.franquias.map((x) => ['Franquia', x] as const), ...dados.valores.map((x) => ['Valor/limite', x] as const)].map(([t, x], i) => (
                    <li key={i}><b className="text-slate-800">{t} {formatarMoeda(x.valor)}</b> · página {x.pagina} · “{x.trecho}”</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-slate-500">Coberturas e franquias não são gravadas automaticamente: lance na grade de coberturas de cada veículo.</p>
              </div>
            )}
          </>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {descartando && <CampoMotivo rotulo="Motivo para descartar o arquivo" valor={motivo} aoMudar={setMotivo} />}
        {pendente ? (
          <div className="flex flex-wrap justify-end gap-2">
            {descartando
              ? <><Botao variante="secundario" onClick={() => setDescartando(false)}>Voltar</Botao><Botao variante="perigo" carregando={salvando} onClick={descartar}>Descartar arquivo</Botao></>
              : <><Botao variante="secundario" onClick={() => setDescartando(true)}>Descartar arquivo</Botao>
                <Botao carregando={salvando} disabled={!dados} onClick={confirmar}>Confirmar conferência</Botao></>}
          </div>
        ) : <div className="flex justify-end"><Botao variante="secundario" onClick={aoFechar}>Fechar</Botao></div>}
      </div>
    </Modal>
  );
}
