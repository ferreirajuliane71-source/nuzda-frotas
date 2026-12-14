import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus, Search, Truck, Snowflake } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { formatarKm } from '../lib/formatos';
import { exibirPlaca, normalizarPlaca } from '../lib/validacoes';
import { COMBUSTIVEIS, NOME_STATUS, type StatusVeiculo, type Veiculo } from '../lib/tipos';
import { Aviso, Botao, CabecalhoPagina, Carregando, Paginacao, Selo } from '../componentes/ui';

const POR_PAGINA = 25;
export const COR_STATUS: Record<StatusVeiculo, 'verde' | 'amarelo' | 'vermelho' | 'cinza'> = {
  disponivel: 'verde', em_manutencao: 'amarelo', indisponivel: 'vermelho', inativo: 'cinza',
};

export function Veiculos() {
  const { pode } = useAuth();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? 'ativos';
  const pagina = Number(params.get('p') ?? 1);
  const [lista, setLista] = useState<Veiculo[] | null>(null);
  const [total, setTotal] = useState(0);
  const [erro, setErro] = useState('');

  const termo = params.get('q') ?? '';
  useEffect(() => {
    let cancelado = false;
    (async () => {
      setLista(null);
      let q = supabase.from('veiculos').select('*', { count: 'exact' }).order('placa');
      if (status === 'ativos') q = q.neq('status', 'inativo');
      else if (status !== 'todos') q = q.eq('status', status);
      if (termo) {
        const t = termo.replace(/[%,()]/g, ' ').trim();
        q = q.or(`placa.ilike.%${normalizarPlaca(t) || t}%,marca.ilike.%${t}%,modelo.ilike.%${t}%`);
      }
      const { data, error, count } = await q.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
      if (cancelado) return;
      if (error) { setErro(mensagemErro(error)); return; }
      setLista(data as Veiculo[]);
      setTotal(count ?? 0);
    })();
    return () => { cancelado = true; };
  }, [status, termo, pagina]);

  function aplicar(novo: Record<string, string>) {
    const p = new URLSearchParams(params);
    Object.entries(novo).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    if (!('p' in novo)) p.delete('p');
    setParams(p);
  }

  return (
    <>
      <CabecalhoPagina titulo="Veículos" subtitulo="Cadastro centralizado da frota" icone={<Truck className="h-5 w-5" />} cor="#1E3A8A"
        acoes={pode('administradora', 'gestor') && <Link to="/veiculos/novo"><Botao icone={<Plus className="h-4 w-4" />}>Novo veículo</Botao></Link>} />

      <div className="cartao mb-4 flex flex-wrap items-end gap-3 p-3">
        <form className="flex min-w-[220px] flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); aplicar({ q: busca.trim() }); }}>
          <input className="campo" placeholder="Pesquisar placa, marca ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Botao type="submit" variante="secundario" icone={<Search className="h-4 w-4" />}>Pesquisar</Botao>
        </form>
        <select className="campo w-auto" value={status} onChange={(e) => aplicar({ status: e.target.value })} aria-label="Filtrar por status">
          <option value="ativos">Ativos (sem inativos)</option>
          <option value="disponivel">Disponíveis</option>
          <option value="em_manutencao">Em manutenção</option>
          <option value="indisponivel">Indisponíveis</option>
          <option value="inativo">Inativos</option>
          <option value="todos">Todos</option>
        </select>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!lista && !erro && <Carregando />}
      {lista && (
        <div className="cartao overflow-hidden">
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Placa</th><th>Veículo</th><th className="hidden md:table-cell">Tipo</th><th className="hidden md:table-cell">Combustível</th><th className="text-right">Km atual</th><th>Status</th></tr></thead>
              <tbody>
                {lista.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">Nenhum veículo encontrado.</td></tr>}
                {lista.map((v) => (
                  <tr key={v.id}>
                    <td><Link to={`/veiculos/${v.id}`} className="font-mono font-semibold text-nuzda-700 hover:underline">{exibirPlaca(v.placa)}</Link></td>
                    <td>{v.marca} {v.modelo} {v.bau_refrigerado && <Snowflake className="inline h-3.5 w-3.5 text-sky-500" aria-label="Baú refrigerado" />}</td>
                    <td className="hidden md:table-cell">{v.tipo_veiculo}</td>
                    <td className="hidden md:table-cell">{COMBUSTIVEIS[v.combustivel] ?? v.combustivel}</td>
                    <td className="text-right whitespace-nowrap">{formatarKm(v.km_atual)}</td>
                    <td><Selo cor={COR_STATUS[v.status]}>{NOME_STATUS[v.status]}</Selo></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacao pagina={pagina} total={total} porPagina={POR_PAGINA} aoMudar={(p) => aplicar({ p: String(p) })} />
        </div>
      )}
    </>
  );
}
