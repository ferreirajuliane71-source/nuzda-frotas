// Proposta de renovação: dados gerais (as coberturas por veículo são preenchidas na tela de comparação).
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { enviarPdfSeguro } from '../../lib/fotos';
import { decimalParaCampo, lerDecimal } from '../../lib/formatos';
import { FORMAS_PAGAMENTO } from '../../lib/seguros';
import { Aviso, Botao, Campo, Modal } from '../../componentes/ui';
import { useNotificar } from '../../componentes/notificacoes';
import type { Apolice } from './FormApolice';

export interface Proposta {
  id: string; apolice_id: string; seguradora: string; corretora: string | null; vigencia_inicio: string | null; vigencia_fim: string | null;
  premio_total: number | null; forma_pagamento: string | null; parcelas: number | null; valor_segurado: number | null; assistencia: string | null;
  guincho: string | null; restricoes: string | null; exclusoes: string | null; observacoes: string | null; caminho: string | null;
  nome_original: string | null; status: string; apolice_gerada_id: string | null; versao: number;
}

export function FormProposta({ apolice, atual, aoFechar, aoSalvar }: {
  apolice: Apolice; atual?: Proposta; aoFechar: () => void; aoSalvar: (id: string) => void;
}) {
  const notificar = useNotificar();
  const [f, setF] = useState({
    seguradora: atual?.seguradora ?? '', corretora: atual?.corretora ?? apolice.corretora ?? '',
    vigencia_inicio: atual?.vigencia_inicio ?? apolice.vigencia_fim, vigencia_fim: atual?.vigencia_fim ?? '',
    premio_total: decimalParaCampo(atual?.premio_total), forma_pagamento: atual?.forma_pagamento ?? '',
    parcelas: atual?.parcelas != null ? String(atual.parcelas) : '', valor_segurado: decimalParaCampo(atual?.valor_segurado),
    assistencia: atual?.assistencia ?? '', guincho: atual?.guincho ?? '', restricoes: atual?.restricoes ?? '', exclusoes: atual?.exclusoes ?? '',
    observacoes: atual?.observacoes ?? '',
  });
  const [pdf, setPdf] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function salvar() {
    const premio = lerDecimal(f.premio_total), segurado = lerDecimal(f.valor_segurado);
    const parcelas = f.parcelas.trim() ? Number(f.parcelas) : null;
    if (f.seguradora.trim().length < 2) { setErro('Informe a seguradora da proposta.'); return; }
    if (Number.isNaN(premio) || (premio ?? 0) < 0 || Number.isNaN(segurado) || (segurado ?? 0) < 0) { setErro('Confira os valores em R$.'); return; }
    if (parcelas != null && (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 24)) { setErro('Parcelas: de 1 a 24.'); return; }
    if (f.vigencia_inicio && f.vigencia_fim && f.vigencia_fim <= f.vigencia_inicio) { setErro('O término precisa ser depois do início.'); return; }
    setSalvando(true);
    try {
      const caminho = pdf ? await enviarPdfSeguro('p', pdf) : undefined;
      const txt = (v: string) => v.trim() || null;
      const dados: Record<string, unknown> = {
        seguradora: f.seguradora.trim(), corretora: txt(f.corretora), vigencia_inicio: f.vigencia_inicio || null, vigencia_fim: f.vigencia_fim || null,
        premio_total: premio, forma_pagamento: f.forma_pagamento || null, parcelas, valor_segurado: segurado, assistencia: txt(f.assistencia),
        guincho: txt(f.guincho), restricoes: txt(f.restricoes), exclusoes: txt(f.exclusoes), observacoes: txt(f.observacoes),
        ...(caminho ? { caminho, nome_original: pdf!.name.slice(0, 200) } : {}),
      };
      const r = atual
        ? await supabase.from('propostas_seguro').update(dados).eq('id', atual.id).eq('versao', atual.versao).select('id')
        : await supabase.from('propostas_seguro').insert({ ...dados, apolice_id: apolice.id }).select('id');
      if (r.error) throw r.error;
      if (!r.data?.length) throw new Error('Outra pessoa alterou esta proposta. Recarregue a página.');
      notificar('sucesso', atual ? 'Proposta corrigida.' : 'Proposta cadastrada. Agora preencha as coberturas de cada veículo.');
      aoSalvar(r.data[0].id);
    } catch (e) { setErro(mensagemErro(e)); }
    finally { setSalvando(false); }
  }

  return (
    <Modal titulo={atual ? 'Corrigir proposta' : 'Nova proposta de renovação'} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Seguradora" obrigatorio><input className="campo" maxLength={120} value={f.seguradora} onChange={set('seguradora')} /></Campo>
        <Campo rotulo="Corretora"><input className="campo" maxLength={120} value={f.corretora} onChange={set('corretora')} /></Campo>
        <Campo rotulo="Início da vigência"><input type="date" className="campo" value={f.vigencia_inicio} onChange={set('vigencia_inicio')} /></Campo>
        <Campo rotulo="Término da vigência"><input type="date" className="campo" value={f.vigencia_fim} onChange={set('vigencia_fim')} /></Campo>
        <Campo rotulo="Prêmio total (R$)"><input className="campo" inputMode="decimal" value={f.premio_total} onChange={set('premio_total')} /></Campo>
        <Campo rotulo="Valor segurado total (R$)"><input className="campo" inputMode="decimal" value={f.valor_segurado} onChange={set('valor_segurado')} /></Campo>
        <Campo rotulo="Forma de pagamento">
          <select className="campo" value={f.forma_pagamento} onChange={set('forma_pagamento')}>
            <option value="">Não informada</option>{Object.entries(FORMAS_PAGAMENTO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Parcelas"><input className="campo" type="number" min={1} max={24} value={f.parcelas} onChange={set('parcelas')} /></Campo>
        <Campo rotulo="Assistência 24 horas"><input className="campo" maxLength={500} value={f.assistencia} onChange={set('assistencia')} /></Campo>
        <Campo rotulo="Guincho"><input className="campo" maxLength={500} placeholder="Ex.: 500 km" value={f.guincho} onChange={set('guincho')} /></Campo>
        <Campo rotulo="Restrições" className="sm:col-span-2"><textarea className="campo" rows={2} maxLength={2000} value={f.restricoes} onChange={set('restricoes')} /></Campo>
        <Campo rotulo="Exclusões" className="sm:col-span-2"><textarea className="campo" rows={2} maxLength={2000} value={f.exclusoes} onChange={set('exclusoes')} /></Campo>
        <Campo rotulo="Observações" className="sm:col-span-2"><textarea className="campo" rows={2} maxLength={2000} value={f.observacoes} onChange={set('observacoes')} /></Campo>
        {!atual?.caminho && <Campo rotulo="PDF da proposta (opcional)" className="sm:col-span-2">
          <input type="file" accept="application/pdf" className="campo" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
        </Campo>}
      </div>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{atual ? 'Salvar correção' : 'Cadastrar proposta'}</Botao>
      </div>
    </Modal>
  );
}
