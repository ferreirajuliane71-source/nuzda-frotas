import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatarDataHora } from '../lib/formatos';
import type { RegistroAuditoria } from '../lib/tipos';
import { Carregando } from './ui';

const ROTULOS: Record<string, string> = {
  km_atual: 'Quilometragem', status: 'Status', placa: 'Placa', marca: 'Marca', modelo: 'Modelo', ativo: 'Ativo',
  nome_completo: 'Nome', cnh_validade: 'Validade CNH', vigente_ate: 'Fim da vigência', perfil: 'Perfil',
};

function valor(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  return String(v);
}

/** Histórico de alterações de um registro (somente a administradora enxerga a auditoria) */
export function HistoricoAlteracoes({ tabela, registroId }: { tabela: string; registroId: string }) {
  const [lista, setLista] = useState<RegistroAuditoria[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from('auditoria').select('*').eq('tabela', tabela).eq('registro_id', registroId)
      .order('em', { ascending: false }).limit(50)
      .then(async ({ data }) => {
        setLista((data ?? []) as RegistroAuditoria[]);
        const ids = [...new Set((data ?? []).map((r) => r.usuario_id).filter(Boolean))];
        if (ids.length) {
          const { data: us } = await supabase.from('usuarios').select('id, nome').in('id', ids);
          setNomes(Object.fromEntries((us ?? []).map((u) => [u.id, u.nome])));
        }
      });
  }, [tabela, registroId]);

  if (!lista) return <Carregando />;
  if (!lista.length) return <p className="text-sm text-slate-500">Nenhuma alteração registrada.</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {lista.map((r) => (
        <li key={r.id} className="py-2">
          <div className="text-slate-500">{formatarDataHora(r.em)} · {r.usuario_id ? nomes[r.usuario_id] ?? 'Usuário' : 'Sistema'} ·{' '}
            {r.acao === 'INSERT' ? 'Cadastro' : r.acao === 'UPDATE' ? 'Alteração' : 'Exclusão'}</div>
          {r.acao === 'UPDATE' && r.depois && (
            <ul className="mt-1 space-y-0.5">
              {Object.keys(r.depois).map((k) => (
                <li key={k}><span className="font-medium">{ROTULOS[k] ?? k}:</span> {valor(r.antes?.[k])} → {valor(r.depois?.[k])}</li>
              ))}
            </ul>
          )}
          {r.justificativa && <div className="mt-1 text-slate-600 italic">Justificativa: {r.justificativa}</div>}
        </li>
      ))}
    </ul>
  );
}
