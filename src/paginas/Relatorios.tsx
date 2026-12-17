// Relatórios gerenciais (Fase 5): 21 relatórios sob demanda, com filtros, Excel (.xlsx), PDF e impressão.
// Nada é guardado no banco: cada relatório é montado na hora com os dados que o perfil pode ver.
import { useMemo, useState } from 'react';
import { FileBarChart, FileDown, FileSpreadsheet, Play, Printer } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { exibirPlaca } from '../lib/validacoes';
import { useVeiculosOpcoes } from '../lib/opcoes';
import { CATEGORIAS_DESPESA } from '../lib/rotulos';
import { filtroInicial, periodoDoFiltro, type FiltroGerencial as Filtro } from '../lib/gerencial';
import { baixarPdf, baixarXlsx, emitidoEm, somaColuna, textoCelula, totaisSecao, type Relatorio } from '../lib/relatorio';
import { Aviso, Botao, CabecalhoPagina, Carregando } from '../componentes/ui';
import { FiltroGerencial } from '../componentes/FiltroGerencial';
import { useNotificar } from '../componentes/notificacoes';
import { RELATORIOS, type DefRelatorio } from './relatorios/definicoes';

export function Relatorios() {
  const { pode } = useAuth();
  const veiculos = useVeiculosOpcoes();
  const notificar = useNotificar();
  const disponiveis = RELATORIOS.filter((r) => pode(...r.perfis));
  const grupos = [...new Set(disponiveis.map((r) => r.grupo))];
  const [escolhido, setEscolhido] = useState<DefRelatorio | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [gerando, setGerando] = useState(false);
  const [baixando, setBaixando] = useState('');
  const [erro, setErro] = useState('');
  const placas = useMemo(() => Object.fromEntries(veiculos.map((v) => [v.id, v])), [veiculos]);

  function escolher(r: DefRelatorio) { setEscolhido(r); setRel(null); setErro(''); }

  async function gerar() {
    if (!escolhido) return;
    setGerando(true); setErro(''); setRel(null);
    try {
      const per = periodoDoFiltro(filtro);
      const f = escolhido.filtros;
      const veiculo = f.veiculo ? filtro.veiculo : '';
      const categoria = f.categoria ? filtro.categoria : '';
      const filtros = [f.veiculo && (veiculo ? `Placa ${exibirPlaca(placas[veiculo]?.placa ?? '')}` : 'Todos os veículos'),
        f.categoria && (categoria ? CATEGORIAS_DESPESA[categoria] : 'Todas as categorias')].filter(Boolean).join(' · ');
      setRel(await escolhido.gerar({ de: per.de, ate: per.ate, periodo: f.periodo ? per.rotulo : 'Situação atual', veiculo, categoria, filtros, placas }));
    } catch (e) { setErro(mensagemErro(e)); }
    finally { setGerando(false); }
  }

  async function baixar(tipo: 'xlsx' | 'pdf') {
    if (!rel) return;
    setBaixando(tipo);
    try { await (tipo === 'xlsx' ? baixarXlsx(rel) : baixarPdf(rel)); }
    catch (e) { notificar('erro', `Não foi possível gerar o arquivo: ${(e as Error).message}`); }
    finally { setBaixando(''); }
  }

  return (
    <>
      <div className="nao-imprimir">
        <CabecalhoPagina titulo="Relatórios" subtitulo="Gerados na hora, com filtros, em Excel, PDF ou impressão"
          icone={<FileBarChart className="h-5 w-5" />} cor="#0284C7" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav className="nao-imprimir cartao h-fit p-2" aria-label="Lista de relatórios">
          {grupos.map((g) => (
            <div key={g} className="mb-2">
              <div className="eyebrow px-2 pt-2 pb-1">{g}</div>
              {disponiveis.filter((r) => r.grupo === g).map((r) => (
                <button key={r.id} onClick={() => escolher(r)} aria-pressed={escolhido?.id === r.id}
                  className={`block w-full rounded-lg px-2.5 py-2 text-left text-sm ${escolhido?.id === r.id ? 'bg-[#123667] font-semibold text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
                  {r.nome}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-3">
          {!escolhido && <Aviso>Escolha um relatório na lista. Os relatórios respeitam os filtros escolhidos e não ficam guardados no sistema.</Aviso>}
          {escolhido && (
            <>
              <div className="nao-imprimir">
                <h2 className="text-lg font-bold text-slate-900">{escolhido.nome}</h2>
                <p className="mb-3 text-sm text-slate-500">{escolhido.descricao}</p>
                {(escolhido.filtros.periodo || escolhido.filtros.veiculo || escolhido.filtros.categoria) && (
                  <FiltroGerencial filtro={filtro} aoMudar={(f) => { setFiltro(f); setRel(null); }} veiculos={veiculos}
                    semPeriodo={!escolhido.filtros.periodo} semVeiculo={!escolhido.filtros.veiculo} semCategoria={!escolhido.filtros.categoria} />
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao icone={<Play className="h-4 w-4" />} disabled={gerando} onClick={gerar}>{gerando ? 'Gerando…' : 'Gerar relatório'}</Botao>
                  {rel && <>
                    <Botao variante="secundario" icone={<FileSpreadsheet className="h-4 w-4" />} disabled={!!baixando} onClick={() => baixar('xlsx')}>{baixando === 'xlsx' ? 'Gerando…' : 'Excel'}</Botao>
                    <Botao variante="secundario" icone={<FileDown className="h-4 w-4" />} disabled={!!baixando} onClick={() => baixar('pdf')}>{baixando === 'pdf' ? 'Gerando…' : 'PDF'}</Botao>
                    <Botao variante="secundario" icone={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Imprimir</Botao>
                  </>}
                </div>
              </div>
              {erro && <Aviso tipo="erro">{erro}</Aviso>}
              {gerando && <Carregando texto="Montando o relatório…" />}
              {rel && <Previa rel={rel} />}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Prévia na tela; na impressão vira a folha do relatório, com o mascote e o cabeçalho */
function Previa({ rel }: { rel: Relatorio }) {
  return (
    <article className="relatorio-impresso cartao overflow-hidden" aria-label={`Prévia: ${rel.titulo}`}>
      <header className="flex items-center gap-3 bg-[#226CCA] px-4 py-3 text-white">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white">
          <img src="/mascote-nuzda-128.webp" alt="Mascote Nuzda" className="h-10 w-10 object-contain" />
        </span>
        <div>
          <div className="text-[11px] font-bold tracking-wider uppercase opacity-90">Nuzda Frotas · Frigorífico Nuzda</div>
          <h3 className="text-lg font-extrabold">{rel.titulo}</h3>
        </div>
      </header>
      <div className="space-y-4 p-4">
        <p className="text-sm text-slate-600">{[rel.periodo && `Período: ${rel.periodo}`, rel.filtros && `Filtros: ${rel.filtros}`, `Emitido em ${emitidoEm()}`].filter(Boolean).join(' · ')}</p>
        {rel.resumo && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {rel.resumo.map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-painel-2 px-3 py-2">
                <div className="text-xs text-slate-500">{k}</div><div className="font-bold text-slate-900">{v}</div>
              </div>
            ))}
          </div>
        )}
        {rel.secoes.map((s, i) => {
          const tot = s.total && s.linhas.length ? totaisSecao(s) : null;
          return (
            <section key={i}>
              {s.titulo && <h4 className="mb-2 text-sm font-bold tracking-wide text-nuzda-700 uppercase">{s.titulo}</h4>}
              <div className="overflow-x-auto">
                <table className="tabela">
                  <thead><tr>{s.colunas.map((c) => <th key={c.titulo} className={c.tipo && c.tipo !== 'texto' && c.tipo !== 'data' ? 'text-right' : ''}>{c.titulo}</th>)}</tr></thead>
                  <tbody>
                    {!s.linhas.length && <tr><td colSpan={s.colunas.length} className="py-5 text-center text-slate-500">{s.vazio ?? 'Nenhum registro no período.'}</td></tr>}
                    {s.linhas.slice(0, 2000).map((l, j) => (
                      <tr key={j}>{s.colunas.map((c) => (
                        <td key={c.titulo} className={c.tipo && c.tipo !== 'texto' && c.tipo !== 'data' ? 'text-right whitespace-nowrap' : ''}>{textoCelula(c, c.valor(l))}</td>
                      ))}</tr>
                    ))}
                  </tbody>
                  {tot && (
                    <tfoot><tr className="font-bold">{tot.map((v, k) => (
                      <td key={k} className={somaColuna(s.colunas[k]) ? 'text-right whitespace-nowrap' : ''}>{v == null ? '' : typeof v === 'number' ? textoCelula(s.colunas[k], v) : v}</td>
                    ))}</tr></tfoot>
                  )}
                </table>
              </div>
              {s.linhas.length > 2000 && <p className="mt-1 text-xs text-slate-500">A prévia mostra as 2.000 primeiras linhas; o Excel e o PDF trazem todas ({s.linhas.length}).</p>}
            </section>
          );
        })}
        {rel.observacao && <p className="text-xs text-slate-500">{rel.observacao}</p>}
      </div>
    </article>
  );
}
