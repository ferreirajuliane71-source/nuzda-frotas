import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { formatarData } from '../../lib/formatos';
import { CATEGORIAS_MANUTENCAO, STATUS_MANUTENCAO } from '../../lib/rotulos';
import { Campo } from '../../componentes/ui';

interface Opcao { id: string; numero: number; categoria: string; status: string; data_identificacao: string }

/** Vincula um lançamento (óleo ou pneus) a uma manutenção do mesmo veículo, para não contar o valor duas vezes. */
export function SelecaoManutencao({ veiculoId, valor, aoMudar }: { veiculoId: string; valor: string; aoMudar: (id: string) => void }) {
  const [lista, setLista] = useState<Opcao[]>([]);
  useEffect(() => {
    supabase.from('manutencoes').select('id, numero, categoria, status, data_identificacao').eq('veiculo_id', veiculoId)
      .neq('status', 'cancelada').order('numero', { ascending: false }).limit(100)
      .then(({ data }) => setLista((data ?? []) as Opcao[]));
  }, [veiculoId]);
  return (
    <Campo rotulo="Vincular à manutenção" ajuda="Opcional. Evita contar o mesmo valor duas vezes nas despesas.">
      <select className="campo" value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">Sem vínculo</option>
        {lista.map((m) => <option key={m.id} value={m.id}>Nº {m.numero} · {CATEGORIAS_MANUTENCAO[m.categoria]} · {STATUS_MANUTENCAO[m.status]} · {formatarData(m.data_identificacao)}</option>)}
      </select>
    </Campo>
  );
}
