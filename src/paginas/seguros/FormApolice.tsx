// Cadastro, correção e renovação de apólice.
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { mensagemErro } from '../../lib/erros';
import { gravarRegistro } from '../../lib/gravar';
import { decimalParaCampo, lerDecimal } from '../../lib/formatos';
import { FORMAS_PAGAMENTO, TIPOS_SEGURO } from '../../lib/seguros';
import { Aviso, Botao, Campo, Modal } from '../../componentes/ui';
import { CampoMotivo } from '../../componentes/lancamentos';
import { useNotificar } from '../../componentes/notificacoes';

export interface Apolice {
  id: string; numero: string; tipo: string; seguradora: string; corretora: string | null; corretora_contato: string | null;
  vigencia_inicio: string; vigencia_fim: string; premio_total: number; forma_pagamento: string | null; parcelas: number;
  primeiro_vencimento: string | null; valor_segurado: number | null; observacoes: string | null; status: string;
  apolice_anterior_id: string | null; versao: number;
}

/** Valores iniciais vindos de outra fonte (proposta aceita ou leitura do PDF) */
export type Sugestao = Partial<Pick<Apolice, 'numero' | 'seguradora' | 'corretora' | 'vigencia_inicio' | 'vigencia_fim' | 'premio_total' |
  'forma_pagamento' | 'parcelas' | 'valor_segurado'>>;

function maisUmAno(d: string): string {
  const [a, m, dia] = d.split('-').map(Number);
  return `${a + 1}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function FormApolice({ atual, renovar, propostaId, sugestao, aoFechar, aoSalvar }: {
  atual: Apolice | null; renovar?: boolean; propostaId?: string | null; sugestao?: Sugestao;
  aoFechar: () => void; aoSalvar: (id: string) => void;
}) {
  const notificar = useNotificar();
  const base = renovar ? null : atual;
  const [f, setF] = useState({
    numero: sugestao?.numero ?? base?.numero ?? '',
    tipo: atual?.tipo ?? 'veicular',
    seguradora: sugestao?.seguradora ?? atual?.seguradora ?? '',
    corretora: sugestao?.corretora ?? atual?.corretora ?? '',
    corretora_contato: atual?.corretora_contato ?? '',
    vigencia_inicio: sugestao?.vigencia_inicio ?? (renovar && atual ? atual.vigencia_fim : base?.vigencia_inicio ?? ''),
    vigencia_fim: sugestao?.vigencia_fim ?? (renovar && atual ? maisUmAno(atual.vigencia_fim) : base?.vigencia_fim ?? ''),
    premio_total: decimalParaCampo(sugestao?.premio_total ?? base?.premio_total),
    forma_pagamento: sugestao?.forma_pagamento ?? base?.forma_pagamento ?? '',
    parcelas: String(sugestao?.parcelas ?? base?.parcelas ?? 1),
    primeiro_vencimento: base?.primeiro_vencimento ?? '',
    valor_segurado: decimalParaCampo(sugestao?.valor_segurado ?? base?.valor_segurado),
    observacoes: base?.observacoes ?? '',
    motivo: '',
  });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const corrigindo = !!atual && !renovar;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function salvar() {
    const e: Record<string, string> = {};
    const premio = lerDecimal(f.premio_total);
    const segurado = lerDecimal(f.valor_segurado);
    const parcelas = Number(f.parcelas);
    if (!f.numero.trim()) e.numero = 'Informe o número da apólice.';
    if (f.seguradora.trim().length < 2) e.seguradora = 'Informe a seguradora.';
    if (!f.vigencia_inicio) e.vigencia_inicio = 'Informe o início da vigência.';
    if (!f.vigencia_fim) e.vigencia_fim = 'Informe o término da vigência.';
    if (f.vigencia_inicio && f.vigencia_fim && f.vigencia_fim <= f.vigencia_inicio) e.vigencia_fim = 'O término precisa ser depois do início.';
    if (premio == null || Number.isNaN(premio) || premio < 0) e.premio_total = 'Informe o prêmio total (R$).';
    if (segurado != null && (Number.isNaN(segurado) || segurado < 0)) e.valor_segurado = 'Valor inválido.';
    if (!corrigindo && (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 24)) e.parcelas = 'De 1 a 24 parcelas.';
    if (corrigindo && f.motivo.trim().length < 5) e.motivo = 'Informe o motivo da correção (mínimo 5 caracteres).';
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    const dados = {
      numero: f.numero.trim(), seguradora: f.seguradora.trim(), corretora: f.corretora.trim() || null,
      corretora_contato: f.corretora_contato.trim() || null, vigencia_inicio: f.vigencia_inicio, vigencia_fim: f.vigencia_fim,
      premio_total: premio, forma_pagamento: f.forma_pagamento || null, valor_segurado: segurado, observacoes: f.observacoes.trim() || null,
    };
    let id: string | undefined; let erro: string | null = null;
    if (renovar && atual) {
      const r = await supabase.rpc('renovar_apolice', {
        p_apolice_id: atual.id, p_proposta_id: propostaId ?? null, p_numero: dados.numero, p_seguradora: dados.seguradora,
        p_corretora: dados.corretora, p_corretora_contato: dados.corretora_contato, p_vigencia_inicio: dados.vigencia_inicio,
        p_vigencia_fim: dados.vigencia_fim, p_premio_total: dados.premio_total, p_forma_pagamento: dados.forma_pagamento,
        p_parcelas: parcelas, p_primeiro_vencimento: f.primeiro_vencimento || null, p_valor_segurado: dados.valor_segurado,
        p_observacoes: dados.observacoes,
      });
      if (r.error) erro = mensagemErro(r.error); else id = r.data as string;
    } else {
      const r = await gravarRegistro('apolices', atual, corrigindo ? dados
        : { ...dados, tipo: f.tipo, parcelas, primeiro_vencimento: f.primeiro_vencimento || null }, corrigindo ? f.motivo : undefined);
      erro = r.erro; id = r.id;
    }
    setSalvando(false);
    if (erro || !id) { notificar('erro', erro ?? 'Não foi possível salvar.'); return; }
    notificar('sucesso', renovar ? 'Apólice renovada. A anterior continua no histórico.' : corrigindo ? 'Apólice corrigida.' : 'Apólice cadastrada.');
    aoSalvar(id);
  }

  return (
    <Modal titulo={renovar ? 'Renovar apólice' : corrigindo ? 'Corrigir apólice' : 'Nova apólice'} aberto aoFechar={aoFechar} largura="max-w-2xl">
      {renovar && <div className="mb-4"><Aviso>
        {propostaId ? 'A apólice nova recebe os veículos e as coberturas da proposta. ' : 'A apólice nova recebe os veículos e as coberturas da atual. '}
        A apólice atual fica como “renovada”, com todo o histórico preservado.</Aviso></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Número da apólice" obrigatorio erro={erros.numero}>
          <input className="campo" maxLength={60} value={f.numero} onChange={set('numero')} />
        </Campo>
        <Campo rotulo="Tipo de seguro" obrigatorio ajuda={corrigindo || renovar ? 'Não muda depois do cadastro.' : 'Carga e outras modalidades ficam separadas do veicular.'}>
          <select className="campo" value={f.tipo} onChange={set('tipo')} disabled={corrigindo || renovar}>
            {Object.entries(TIPOS_SEGURO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Seguradora" obrigatorio erro={erros.seguradora}>
          <input className="campo" maxLength={120} value={f.seguradora} onChange={set('seguradora')} />
        </Campo>
        <Campo rotulo="Corretora">
          <input className="campo" maxLength={120} value={f.corretora} onChange={set('corretora')} />
        </Campo>
        <Campo rotulo="Contato da corretora" className="sm:col-span-2" ajuda="Nome, telefone ou e-mail.">
          <input className="campo" maxLength={200} value={f.corretora_contato} onChange={set('corretora_contato')} />
        </Campo>
        <Campo rotulo="Início da vigência" obrigatorio erro={erros.vigencia_inicio}>
          <input type="date" className="campo" value={f.vigencia_inicio} onChange={set('vigencia_inicio')} />
        </Campo>
        <Campo rotulo="Término da vigência" obrigatorio erro={erros.vigencia_fim}>
          <input type="date" className="campo" value={f.vigencia_fim} onChange={set('vigencia_fim')} />
        </Campo>
        <Campo rotulo="Prêmio total (R$)" obrigatorio erro={erros.premio_total} ajuda="Valor contratado. Nas despesas entram só as parcelas pagas.">
          <input className="campo" inputMode="decimal" value={f.premio_total} onChange={set('premio_total')} />
        </Campo>
        <Campo rotulo="Valor segurado total (R$)" erro={erros.valor_segurado}>
          <input className="campo" inputMode="decimal" value={f.valor_segurado} onChange={set('valor_segurado')} />
        </Campo>
        <Campo rotulo="Forma de pagamento">
          <select className="campo" value={f.forma_pagamento} onChange={set('forma_pagamento')}>
            <option value="">Não informada</option>{Object.entries(FORMAS_PAGAMENTO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Campo>
        {!corrigindo && <>
          <Campo rotulo="Quantidade de parcelas" obrigatorio erro={erros.parcelas}>
            <input className="campo" type="number" min={1} max={24} value={f.parcelas} onChange={set('parcelas')} />
          </Campo>
          <Campo rotulo="Vencimento da 1ª parcela" ajuda="As demais vencem mês a mês. Dá para ajustar cada parcela depois.">
            <input type="date" className="campo" value={f.primeiro_vencimento} onChange={set('primeiro_vencimento')} />
          </Campo>
        </>}
        <Campo rotulo="Observações" className="sm:col-span-2">
          <textarea className="campo" rows={2} maxLength={2000} value={f.observacoes} onChange={set('observacoes')} />
        </Campo>
        {corrigindo && <div className="sm:col-span-2"><CampoMotivo valor={f.motivo} aoMudar={(v) => setF({ ...f, motivo: v })} erro={erros.motivo} /></div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao carregando={salvando} onClick={salvar}>{renovar ? 'Renovar apólice' : corrigindo ? 'Salvar correção' : 'Cadastrar apólice'}</Botao>
      </div>
    </Modal>
  );
}
