import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bell } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { diasAte, formatarData } from '../lib/formatos';
import { mensagemErro } from '../lib/erros';
import { Aviso, CabecalhoPagina, Carregando, Selo } from '../componentes/ui';

export interface AlertaCnh { id: string; nome_completo: string; cnh_validade: string; dias: number }

/** Alertas de CNH calculados na hora a partir das datas (nenhum registro diário é criado). */
async function buscarAlertasCnh(): Promise<AlertaCnh[]> {
  const { data: conf } = await supabase.from('configuracoes').select('valor').eq('chave', 'cnh_alerta_dias').maybeSingle();
  const antecedencia = Number(conf?.valor ?? 30);
  const limite = new Date(Date.now() + antecedencia * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from('motoristas')
    .select('id, nome_completo, cnh_validade').eq('ativo', true).not('cnh_validade', 'is', null)
    .lte('cnh_validade', limite).order('cnh_validade');
  if (error) throw error;
  return (data ?? []).map((m) => ({ ...m, cnh_validade: m.cnh_validade as string, dias: diasAte(m.cnh_validade as string) }));
}

export function useAlertasCnh(): number {
  const { pode } = useAuth();
  const [n, setN] = useState(0);
  const permitido = pode('administradora', 'gestor');
  useEffect(() => {
    if (!permitido) return;
    buscarAlertasCnh().then((l) => setN(l.length)).catch(() => setN(0));
  }, [permitido]);
  return n;
}

export function Alertas() {
  const { pode } = useAuth();
  const [lista, setLista] = useState<AlertaCnh[] | null>(null);
  const [erro, setErro] = useState('');
  const permitido = pode('administradora', 'gestor');

  useEffect(() => {
    if (!permitido) { setLista([]); return; }
    buscarAlertasCnh().then(setLista).catch((e) => setErro(mensagemErro(e)));
  }, [permitido]);

  return (
    <>
      <CabecalhoPagina titulo="Central de alertas e pendências" subtitulo="Calculados na hora a partir dos cadastros"
        icone={<Bell className="h-5 w-5" />} cor="#DC2626" />
      <div className="mb-4"><Aviso>Nesta fase a central mostra os alertas de CNH. Checklists, manutenção, óleo, seguros, quilometragem e capacidade entram junto com seus módulos.</Aviso></div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-x-auto">
          <table className="tabela">
            <thead><tr><th>Alerta</th><th>Motorista</th><th>Validade da CNH</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-slate-500">Nenhum alerta no momento.</td></tr>}
              {lista.map((a) => (
                <tr key={a.id}>
                  <td>{a.dias < 0 ? 'CNH vencida' : 'CNH próxima do vencimento'}</td>
                  <td><Link className="text-nuzda-700 hover:underline" to={`/motoristas?id=${a.id}`}>{a.nome_completo}</Link></td>
                  <td>{formatarData(a.cnh_validade)}</td>
                  <td>{a.dias < 0 ? <Selo cor="vermelho">Vencida há {-a.dias} dia(s)</Selo>
                    : a.dias === 0 ? <Selo cor="vermelho">Vence hoje</Selo>
                    : <Selo cor="amarelo">Vence em {a.dias} dia(s)</Selo>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
