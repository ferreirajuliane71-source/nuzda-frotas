// Filtros da gestão gerencial: mês, ano ou período personalizado, placa e categoria de despesa.
import { Campo } from './ui';
import { SelecaoVeiculo } from './lancamentos';
import type { OpcaoVeiculo } from '../lib/opcoes';
import { CATEGORIAS_DESPESA } from '../lib/rotulos';
import { hojeBrasilia } from '../lib/formatos';
import type { FiltroGerencial as Filtro, ModoPeriodo } from '../lib/gerencial';

export function FiltroGerencial({ filtro, aoMudar, veiculos, semCategoria, semPeriodo, semVeiculo }:
  { filtro: Filtro; aoMudar: (f: Filtro) => void; veiculos: OpcaoVeiculo[]; semCategoria?: boolean; semPeriodo?: boolean; semVeiculo?: boolean }) {
  const hoje = hojeBrasilia();
  const anoAtual = Number(hoje.slice(0, 4));
  const anos = Array.from({ length: 6 }, (_, i) => String(anoAtual - i));
  const muda = (p: Partial<Filtro>) => aoMudar({ ...filtro, ...p });
  return (
    <div className="cartao nao-imprimir grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6">
      {!semPeriodo && <><Campo rotulo="Ver por">
        <select className="campo" value={filtro.modo} onChange={(e) => muda({ modo: e.target.value as ModoPeriodo })}>
          <option value="mes">Mês</option><option value="ano">Ano</option><option value="periodo">Período personalizado</option>
        </select>
      </Campo>
      {filtro.modo === 'mes' && (
        <Campo rotulo="Mês">
          <input type="month" className="campo" value={filtro.mes} max={hoje.slice(0, 7)} onChange={(e) => e.target.value && muda({ mes: e.target.value })} />
        </Campo>
      )}
      {filtro.modo === 'ano' && (
        <Campo rotulo="Ano">
          <select className="campo" value={filtro.ano} onChange={(e) => muda({ ano: e.target.value })}>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Campo>
      )}
      {filtro.modo === 'periodo' && (
        <>
          <Campo rotulo="De">
            <input type="date" className="campo" value={filtro.de} max={filtro.ate} onChange={(e) => e.target.value && muda({ de: e.target.value })} />
          </Campo>
          <Campo rotulo="Até">
            <input type="date" className="campo" value={filtro.ate} min={filtro.de} max={hoje} onChange={(e) => e.target.value && muda({ ate: e.target.value })} />
          </Campo>
        </>
      )}
      </>}
      {!semVeiculo && <SelecaoVeiculo veiculos={veiculos} valor={filtro.veiculo} todos incluirInativos aoMudar={(v) => muda({ veiculo: v })} />}
      {!semCategoria && (
        <Campo rotulo="Categoria de despesa">
          <select className="campo" value={filtro.categoria} onChange={(e) => muda({ categoria: e.target.value })}>
            <option value="">Todas</option>
            {Object.entries(CATEGORIAS_DESPESA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
      )}
    </div>
  );
}
