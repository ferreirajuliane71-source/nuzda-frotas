import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Pencil, Power, Gauge, Target, History, Truck, RefreshCw, Type } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { decimalParaCampo, formatarData, formatarDataHora, formatarDecimal, formatarKm, lerDecimal } from '../lib/formatos';
import { exibirPlaca, placaValida } from '../lib/validacoes';
import { COMBUSTIVEIS, NOME_STATUS, type MetaConsumo, type Veiculo } from '../lib/tipos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando, ItemDado, Modal, Selo } from '../componentes/ui';
import { ModalJustificativa } from '../componentes/ModalJustificativa';
import { HistoricoAlteracoes } from '../componentes/HistoricoAlteracoes';
import { useNotificar } from '../componentes/notificacoes';
import { COR_STATUS } from './Veiculos';

export function VeiculoDetalhe() {
  const { id } = useParams();
  const { pode } = useAuth();
  const notificar = useNotificar();
  const gestao = pode('administradora', 'gestor');
  const [v, setV] = useState<Veiculo | null>(null);
  const [motorista, setMotorista] = useState<string | null>(null);
  const [metas, setMetas] = useState<MetaConsumo[]>([]);
  const [erro, setErro] = useState('');
  const [modal, setModal] = useState<'' | 'status' | 'km' | 'placa' | 'meta'>('');
  const [novoKm, setNovoKm] = useState('');
  const [novaPlaca, setNovaPlaca] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('veiculos').select('*').eq('id', id).single();
    if (error) { setErro(mensagemErro(error)); return; }
    setV(data as Veiculo);
    const m = await supabase.from('veiculo_metas_consumo').select('*').eq('veiculo_id', id).order('vigente_desde', { ascending: false });
    setMetas((m.data ?? []) as MetaConsumo[]);
    if (data.motorista_habitual_id) {
      const mt = await supabase.from('motoristas_contato').select('nome_completo').eq('id', data.motorista_habitual_id).maybeSingle();
      setMotorista(mt.data?.nome_completo ?? null);
    } else setMotorista(null);
  }, [id]);

  useEffect(() => { carregar(); }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!v) return <Carregando />;

  const inativo = v.status === 'inativo';
  const metaAtual = metas.find((m) => !m.vigente_ate);

  async function rpc(nome: string, args: Record<string, unknown>, sucesso: string): Promise<string | null> {
    const { error } = await supabase.rpc(nome, args);
    if (error) return mensagemErro(error);
    notificar('sucesso', sucesso);
    await carregar();
    return null;
  }

  return (
    <>
      <CabecalhoPagina
        titulo={exibirPlaca(v.placa)}
        subtitulo={`${v.marca} ${v.modelo}${v.ano_fabricacao ? ` · ${v.ano_fabricacao}/${v.ano_modelo ?? ''}` : ''}`}
        icone={<Truck className="h-5 w-5" />} cor="#1E3A8A"
        acoes={gestao && (
          <>
            {!inativo && <Link to={`/veiculos/${v.id}/editar`}><Botao variante="secundario" icone={<Pencil className="h-4 w-4" />}>Editar</Botao></Link>}
            <Botao variante="secundario" icone={<Gauge className="h-4 w-4" />} onClick={() => { setNovoKm(String(v.km_atual)); setModal('km'); }}>Ajustar km</Botao>
            <Botao variante="secundario" icone={<Type className="h-4 w-4" />} onClick={() => { setNovaPlaca(v.placa); setModal('placa'); }}>Corrigir placa</Botao>
            <Botao variante={inativo ? 'primario' : 'perigo'} icone={inativo ? <RefreshCw className="h-4 w-4" /> : <Power className="h-4 w-4" />} onClick={() => setModal('status')}>
              {inativo ? 'Reativar' : 'Inativar'}
            </Botao>
          </>
        )}
      />

      {inativo && <div className="mb-4"><Aviso tipo="alerta">Veículo inativo. O histórico continua preservado e consultável.</Aviso></div>}

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="cartao p-5 xl:col-span-2">
          <h2 className="mb-4 font-semibold text-slate-800">Dados cadastrais</h2>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ItemDado rotulo="Status" valor={<Selo cor={COR_STATUS[v.status]}>{NOME_STATUS[v.status]}</Selo>} />
            <ItemDado rotulo="Quilometragem atual" valor={formatarKm(v.km_atual)} />
            <ItemDado rotulo="Tipo" valor={v.tipo_veiculo} />
            <ItemDado rotulo="Combustível" valor={COMBUSTIVEIS[v.combustivel] ?? v.combustivel} />
            <ItemDado rotulo="Capacidade dos tanques" valor={v.capacidade_tanque_l != null ? `${formatarDecimal(v.capacidade_tanque_l)} L` : null} />
            <ItemDado rotulo="Capacidade de carga" valor={v.capacidade_carga_kg != null ? `${formatarDecimal(v.capacidade_carga_kg, 0)} kg` : null} />
            <ItemDado rotulo="Carroceria" valor={v.tipo_carroceria} />
            <ItemDado rotulo="Baú refrigerado" valor={v.bau_refrigerado ? 'Sim' : 'Não'} />
            {v.bau_refrigerado && <ItemDado rotulo="Refrigeração consome combustível" valor={v.refrigeracao_consome_combustivel ? `Sim${v.alimentacao_refrigeracao ? ` (${v.alimentacao_refrigeracao})` : ''}` : 'Não'} />}
            <ItemDado rotulo="RENAVAM" valor={v.renavam} />
            <ItemDado rotulo="Chassi" valor={v.chassi} />
            <ItemDado rotulo="Data de aquisição" valor={v.data_aquisicao ? formatarData(v.data_aquisicao) : null} />
            <ItemDado rotulo="Motorista habitual" valor={motorista} />
            <ItemDado rotulo="Checklist semanal" valor={v.sujeito_checklist ? 'Sujeito' : 'Não sujeito'} />
            <ItemDado rotulo="Atualizado em" valor={formatarDataHora(v.atualizado_em)} />
          </dl>
          {(v.caracteristicas_operacionais || v.observacoes) && (
            <dl className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <ItemDado rotulo="Características operacionais" valor={v.caracteristicas_operacionais} />
              <ItemDado rotulo="Observações" valor={v.observacoes} />
            </dl>
          )}
        </section>

        <section className="cartao p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-800"><Target className="h-4 w-4 text-orange-600" />Meta de consumo</h2>
            {gestao && !inativo && <Botao variante="secundario" className="px-3 py-1" onClick={() => setModal('meta')}>{metaAtual ? 'Nova meta' : 'Definir'}</Botao>}
          </div>
          {metaAtual ? (
            <dl className="grid grid-cols-2 gap-3">
              <ItemDado rotulo="Média esperada" valor={`${formatarDecimal(metaAtual.media_esperada_kml)} km/l`} />
              <ItemDado rotulo="Mínima aceitável" valor={metaAtual.media_minima_kml != null ? `${formatarDecimal(metaAtual.media_minima_kml)} km/l` : null} />
              <ItemDado rotulo="Tolerância" valor={`${formatarDecimal(metaAtual.tolerancia_pct, 0)}%`} />
              <ItemDado rotulo="Km de referência" valor={metaAtual.km_referencia != null ? formatarKm(metaAtual.km_referencia) : null} />
              <ItemDado rotulo="Vigente desde" valor={formatarData(metaAtual.vigente_desde)} />
            </dl>
          ) : <p className="text-sm text-slate-500">Sem meta definida: o sinaleiro de consumo ficará cinza (informações insuficientes).</p>}
          {metas.length > 1 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-nuzda-700">Metas anteriores ({metas.length - 1})</summary>
              <ul className="mt-2 space-y-1 text-slate-600">
                {metas.filter((m) => m.vigente_ate).map((m) => (
                  <li key={m.id}>{formatarDecimal(m.media_esperada_kml)} km/l · tolerância {formatarDecimal(m.tolerancia_pct, 0)}% · {formatarData(m.vigente_desde)} a {formatarData(m.vigente_ate)}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      </div>

      <section className="cartao mt-5 p-5">
        <h2 className="mb-2 font-semibold text-slate-800">Histórico do veículo</h2>
        <p className="text-sm text-slate-500">Abastecimentos, consumo, trocas de óleo, pneus e manutenções (Fase 2), checklists e pendências (Fase 3), seguros (Fase 4) e despesas acumuladas (Fase 5) aparecerão aqui conforme cada módulo for entregue.</p>
      </section>

      {pode('administradora') && (
        <section className="cartao mt-5 p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><History className="h-4 w-4" />Histórico de alterações</h2>
          <HistoricoAlteracoes key={v.versao} tabela="veiculos" registroId={v.id} />
        </section>
      )}

      <ModalJustificativa titulo={inativo ? 'Reativar veículo' : 'Inativar veículo'} aberto={modal === 'status'} aoFechar={() => setModal('')}
        textoBotao={inativo ? 'Reativar' : 'Inativar'} perigo={!inativo}
        aoConfirmar={(j) => rpc('alterar_status_veiculo', { p_veiculo_id: v.id, p_status: inativo ? 'disponivel' : 'inativo', p_justificativa: j, p_versao: v.versao },
          inativo ? 'Veículo reativado.' : 'Veículo inativado. O histórico foi preservado.')}>
        <p className="text-sm text-slate-600">{inativo ? 'O veículo voltará como Disponível.' : 'O veículo deixa de aparecer nas pendências e seleções, mas nenhum registro é apagado.'}</p>
      </ModalJustificativa>

      <ModalJustificativa titulo="Ajustar quilometragem" aberto={modal === 'km'} aoFechar={() => setModal('')} textoBotao="Salvar ajuste"
        aoConfirmar={(j) => {
          const km = Number(novoKm.replace(/\D/g, ''));
          if (!novoKm || Number.isNaN(km)) return Promise.resolve('Informe a quilometragem.');
          return rpc('ajustar_km_veiculo', { p_veiculo_id: v.id, p_km: km, p_justificativa: j, p_versao: v.versao }, 'Quilometragem ajustada.');
        }}>
        <Aviso tipo="alerta">Use somente em situações excepcionais, como troca do hodômetro ou erro de digitação. Fica registrado quem fez e por quê.</Aviso>
        <Campo rotulo="Nova quilometragem (km)" obrigatorio ajuda={`Atual: ${formatarKm(v.km_atual)}`}>
          <input className="campo" inputMode="numeric" value={novoKm} onChange={(e) => setNovoKm(e.target.value.replace(/\D/g, ''))} />
        </Campo>
      </ModalJustificativa>

      <ModalJustificativa titulo="Corrigir placa" aberto={modal === 'placa'} aoFechar={() => setModal('')} textoBotao="Corrigir"
        aoConfirmar={(j) => placaValida(novaPlaca)
          ? rpc('corrigir_placa_veiculo', { p_veiculo_id: v.id, p_placa: novaPlaca, p_justificativa: j, p_versao: v.versao }, 'Placa corrigida.')
          : Promise.resolve('Placa inválida. Use ABC1234 ou ABC1D23.')}>
        <Campo rotulo="Placa correta" obrigatorio>
          <input className="campo font-mono uppercase" maxLength={8} value={novaPlaca} onChange={(e) => setNovaPlaca(e.target.value.toUpperCase())} />
        </Campo>
      </ModalJustificativa>

      <ModalMeta aberto={modal === 'meta'} aoFechar={() => setModal('')} atual={metaAtual}
        aoSalvar={(m) => rpc('definir_meta_consumo', { p_veiculo_id: v.id, ...m }, 'Nova meta de consumo registrada. A anterior foi preservada.')} />
    </>
  );
}

function ModalMeta({ aberto, aoFechar, atual, aoSalvar }: {
  aberto: boolean; aoFechar: () => void; atual?: MetaConsumo;
  aoSalvar: (m: Record<string, unknown>) => Promise<string | null>;
}) {
  const [f, setF] = useState({ esperada: '', minima: '', tolerancia: '10', kmRef: '', obs: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (aberto) {
      setErro('');
      setF({
        esperada: decimalParaCampo(atual?.media_esperada_kml), minima: decimalParaCampo(atual?.media_minima_kml),
        tolerancia: decimalParaCampo(atual?.tolerancia_pct ?? 10), kmRef: atual?.km_referencia?.toString() ?? '', obs: '',
      });
    }
  }, [aberto, atual]);

  async function salvar() {
    const esperada = lerDecimal(f.esperada);
    const minima = lerDecimal(f.minima);
    const tolerancia = lerDecimal(f.tolerancia);
    if (esperada === null || Number.isNaN(esperada) || esperada <= 0) { setErro('Informe a média esperada em km/l (ex.: 3,5).'); return; }
    if (minima !== null && (Number.isNaN(minima) || minima <= 0 || minima > esperada)) { setErro('A média mínima deve ser positiva e não maior que a esperada.'); return; }
    if (tolerancia === null || Number.isNaN(tolerancia) || tolerancia < 0 || tolerancia > 100) { setErro('Tolerância entre 0 e 100%.'); return; }
    setEnviando(true);
    const r = await aoSalvar({
      p_media_esperada_kml: esperada, p_media_minima_kml: minima, p_tolerancia_pct: tolerancia,
      p_km_referencia: f.kmRef ? Number(f.kmRef) : null, p_observacoes: f.obs,
    });
    setEnviando(false);
    if (r) setErro(r); else aoFechar();
  }

  return (
    <Modal titulo="Meta de consumo" aberto={aberto} aoFechar={aoFechar}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Média esperada (km/l)" obrigatorio><input className="campo" inputMode="decimal" value={f.esperada} onChange={(e) => setF({ ...f, esperada: e.target.value })} /></Campo>
        <Campo rotulo="Média mínima aceitável (km/l)"><input className="campo" inputMode="decimal" value={f.minima} onChange={(e) => setF({ ...f, minima: e.target.value })} /></Campo>
        <Campo rotulo="Tolerância de consumo excedente (%)" obrigatorio><input className="campo" inputMode="decimal" value={f.tolerancia} onChange={(e) => setF({ ...f, tolerancia: e.target.value })} /></Campo>
        <Campo rotulo="Km de referência"><input className="campo" inputMode="numeric" value={f.kmRef} onChange={(e) => setF({ ...f, kmRef: e.target.value.replace(/\D/g, '') })} /></Campo>
        <Campo rotulo="Observações" className="sm:col-span-2"><textarea className="campo" rows={2} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
      </div>
      <p className="mt-3 text-xs text-slate-500">A meta atual é encerrada e preservada; análises antigas continuam usando a meta da época.</p>
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <div className="mt-4 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>Cancelar</Botao>
        <Botao carregando={enviando} onClick={salvar}>Salvar meta</Botao>
      </div>
    </Modal>
  );
}
