import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Truck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { decimalParaCampo, lerDecimal } from '../lib/formatos';
import { chassiValido, exibirPlaca, normalizarPlaca, placaValida, renavamValido } from '../lib/validacoes';
import { COMBUSTIVEIS, NOME_STATUS, TIPOS_VEICULO, type Motorista, type Veiculo } from '../lib/tipos';
import { Aviso, Botao, CabecalhoPagina, Campo, Carregando } from '../componentes/ui';
import { useNotificar } from '../componentes/notificacoes';
import { useAvisoSaida } from '../componentes/useAvisoSaida';

interface Form {
  placa: string; marca: string; modelo: string; ano_fabricacao: string; ano_modelo: string; tipo_veiculo: string;
  combustivel: string; renavam: string; chassi: string; km_atual: string; data_aquisicao: string;
  capacidade_carga_kg: string; capacidade_tanque_l: string; tipo_carroceria: string; bau_refrigerado: boolean;
  refrigeracao_consome_combustivel: boolean; alimentacao_refrigeracao: string; motorista_habitual_id: string;
  sujeito_checklist: boolean; observacoes: string; caracteristicas_operacionais: string; status: string;
  oleo_intervalo_km: string; oleo_intervalo_meses: string;
}

const VAZIO: Form = {
  placa: '', marca: '', modelo: '', ano_fabricacao: '', ano_modelo: '', tipo_veiculo: '', combustivel: 'diesel_s10',
  renavam: '', chassi: '', km_atual: '', data_aquisicao: '', capacidade_carga_kg: '', capacidade_tanque_l: '',
  tipo_carroceria: '', bau_refrigerado: false, refrigeracao_consome_combustivel: false, alimentacao_refrigeracao: '',
  motorista_habitual_id: '', sujeito_checklist: true, observacoes: '', caracteristicas_operacionais: '', status: 'disponivel',
  oleo_intervalo_km: '', oleo_intervalo_meses: '',
};

function paraForm(v: Veiculo): Form {
  return {
    placa: exibirPlaca(v.placa), marca: v.marca, modelo: v.modelo, ano_fabricacao: v.ano_fabricacao?.toString() ?? '',
    ano_modelo: v.ano_modelo?.toString() ?? '', tipo_veiculo: v.tipo_veiculo, combustivel: v.combustivel,
    renavam: v.renavam ?? '', chassi: v.chassi ?? '', km_atual: String(v.km_atual), data_aquisicao: v.data_aquisicao ?? '',
    capacidade_carga_kg: decimalParaCampo(v.capacidade_carga_kg), capacidade_tanque_l: decimalParaCampo(v.capacidade_tanque_l),
    tipo_carroceria: v.tipo_carroceria ?? '', bau_refrigerado: v.bau_refrigerado,
    refrigeracao_consome_combustivel: v.refrigeracao_consome_combustivel, alimentacao_refrigeracao: v.alimentacao_refrigeracao ?? '',
    motorista_habitual_id: v.motorista_habitual_id ?? '', sujeito_checklist: v.sujeito_checklist, observacoes: v.observacoes ?? '',
    caracteristicas_operacionais: v.caracteristicas_operacionais ?? '', status: v.status,
    oleo_intervalo_km: v.oleo_intervalo_km?.toString() ?? '', oleo_intervalo_meses: v.oleo_intervalo_meses?.toString() ?? '',
  };
}

function validar(f: Form, novo: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  const ano = new Date().getFullYear();
  if (novo && !placaValida(f.placa)) e.placa = 'Placa inválida. Use ABC1234 ou ABC1D23.';
  if (!f.marca.trim()) e.marca = 'Informe a marca.';
  if (!f.modelo.trim()) e.modelo = 'Informe o modelo.';
  if (!f.tipo_veiculo) e.tipo_veiculo = 'Escolha o tipo.';
  const af = f.ano_fabricacao ? Number(f.ano_fabricacao) : null;
  const am = f.ano_modelo ? Number(f.ano_modelo) : null;
  if (af !== null && (!Number.isInteger(af) || af < 1950 || af > ano + 1)) e.ano_fabricacao = 'Ano inválido.';
  if (am !== null && (!Number.isInteger(am) || am < 1950 || am > ano + 2)) e.ano_modelo = 'Ano inválido.';
  if (af && am && (am < af || am > af + 1)) e.ano_modelo = 'Deve ser igual ou 1 ano depois da fabricação.';
  if (f.renavam && !renavamValido(f.renavam)) e.renavam = 'RENAVAM com 9 a 11 números.';
  if (f.chassi && !chassiValido(f.chassi)) e.chassi = '17 caracteres, sem I, O e Q.';
  const km = f.km_atual.replace(/\D/g, '');
  if (!km) e.km_atual = 'Informe a quilometragem atual.';
  for (const c of ['capacidade_carga_kg', 'capacidade_tanque_l'] as const) {
    const n = lerDecimal(f[c]);
    if (n !== null && (Number.isNaN(n) || n <= 0)) e[c] = 'Valor inválido.';
  }
  if (f.oleo_intervalo_km && (Number(f.oleo_intervalo_km) < 100 || Number(f.oleo_intervalo_km) > 200000)) e.oleo_intervalo_km = 'Entre 100 e 200.000 km.';
  if (f.oleo_intervalo_meses && (Number(f.oleo_intervalo_meses) < 1 || Number(f.oleo_intervalo_meses) > 36)) e.oleo_intervalo_meses = 'Entre 1 e 36 meses.';
  return e;
}

export function VeiculoForm() {
  const { id } = useParams();
  const novo = !id;
  const navegar = useNavigate();
  const notificar = useNotificar();
  const [form, setForm] = useState<Form>(VAZIO);
  const [original, setOriginal] = useState<Veiculo | null>(null);
  const [motoristas, setMotoristas] = useState<Pick<Motorista, 'id' | 'nome_completo'>[]>([]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const [carregando, setCarregando] = useState(!novo);
  useAvisoSaida(alterado && !salvando);

  useEffect(() => {
    supabase.from('motoristas').select('id, nome_completo').eq('ativo', true).order('nome_completo')
      .then(({ data }) => setMotoristas(data ?? []));
    if (!id) return;
    supabase.from('veiculos').select('*').eq('id', id).single().then(({ data, error }) => {
      if (error) setErroGeral(mensagemErro(error));
      else { setOriginal(data as Veiculo); setForm(paraForm(data as Veiculo)); }
      setCarregando(false);
    });
  }, [id]);

  function mudar<K extends keyof Form>(campo: K, valor: Form[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
    setAlterado(true);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErroGeral('');
    const v = validar(form, novo);
    setErros(v);
    if (Object.keys(v).length) { setErroGeral('Corrija os campos destacados.'); return; }

    const dados = {
      marca: form.marca.trim(), modelo: form.modelo.trim(),
      ano_fabricacao: form.ano_fabricacao ? Number(form.ano_fabricacao) : null,
      ano_modelo: form.ano_modelo ? Number(form.ano_modelo) : null,
      tipo_veiculo: form.tipo_veiculo, combustivel: form.combustivel,
      renavam: form.renavam || null, chassi: form.chassi || null,
      km_atual: Number(form.km_atual.replace(/\D/g, '')), data_aquisicao: form.data_aquisicao || null,
      capacidade_carga_kg: lerDecimal(form.capacidade_carga_kg), capacidade_tanque_l: lerDecimal(form.capacidade_tanque_l),
      tipo_carroceria: form.tipo_carroceria.trim() || null, bau_refrigerado: form.bau_refrigerado,
      refrigeracao_consome_combustivel: form.bau_refrigerado && form.refrigeracao_consome_combustivel,
      alimentacao_refrigeracao: form.bau_refrigerado ? form.alimentacao_refrigeracao.trim() || null : null,
      motorista_habitual_id: form.motorista_habitual_id || null, sujeito_checklist: form.sujeito_checklist,
      observacoes: form.observacoes.trim() || null, caracteristicas_operacionais: form.caracteristicas_operacionais.trim() || null,
      oleo_intervalo_km: form.oleo_intervalo_km ? Number(form.oleo_intervalo_km) : null,
      oleo_intervalo_meses: form.oleo_intervalo_meses ? Number(form.oleo_intervalo_meses) : null,
    };

    setSalvando(true);
    if (novo) {
      const { data, error } = await supabase.from('veiculos')
        .insert({ ...dados, placa: normalizarPlaca(form.placa), status: form.status }).select('id').single();
      setSalvando(false);
      if (error) { setErroGeral(mensagemErro(error)); return; }
      setAlterado(false);
      notificar('sucesso', `Veículo ${exibirPlaca(form.placa)} cadastrado.`);
      navegar(`/veiculos/${data.id}`, { replace: true });
    } else {
      const extra = original!.status !== 'inativo' ? { status: form.status } : {};
      const { data, error } = await supabase.from('veiculos').update({ ...dados, ...extra })
        .eq('id', id).eq('versao', original!.versao).select('id');
      setSalvando(false);
      if (error) { setErroGeral(mensagemErro(error)); return; }
      if (!data?.length) {
        setErroGeral('Este veículo foi alterado por outra pessoa enquanto você editava. Recarregue a página para ver a versão atual; suas alterações não foram salvas.');
        return;
      }
      setAlterado(false);
      notificar('sucesso', 'Alterações salvas.');
      navegar(`/veiculos/${id}`, { replace: true });
    }
  }

  if (carregando) return <Carregando />;
  const t = (campo: keyof Form) => `campo ${erros[campo] ? 'campo-erro' : ''}`;

  return (
    <>
      <CabecalhoPagina titulo={novo ? 'Novo veículo' : `Editar ${form.placa}`} icone={<Truck className="h-5 w-5" />} cor="#1E3A8A" />
      <form onSubmit={salvar} className="space-y-5" noValidate>
        <section className="cartao grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold text-slate-800 sm:col-span-2 lg:col-span-4">Identificação</h2>
          <Campo rotulo="Placa" obrigatorio erro={erros.placa} ajuda={novo ? 'Sem traço ou com traço; o sistema padroniza.' : 'Correção de placa: use o botão na ficha do veículo.'}>
            <input className={`${t('placa')} font-mono uppercase`} value={form.placa} disabled={!novo} maxLength={8}
              onChange={(e) => mudar('placa', e.target.value.toUpperCase())} />
          </Campo>
          <Campo rotulo="Marca" obrigatorio erro={erros.marca}><input className={t('marca')} value={form.marca} onChange={(e) => mudar('marca', e.target.value)} /></Campo>
          <Campo rotulo="Modelo" obrigatorio erro={erros.modelo}><input className={t('modelo')} value={form.modelo} onChange={(e) => mudar('modelo', e.target.value)} /></Campo>
          <Campo rotulo="Tipo de veículo" obrigatorio erro={erros.tipo_veiculo}>
            <select className={t('tipo_veiculo')} value={form.tipo_veiculo} onChange={(e) => mudar('tipo_veiculo', e.target.value)}>
              <option value="">Selecione…</option>
              {TIPOS_VEICULO.map((x) => <option key={x}>{x}</option>)}
              {form.tipo_veiculo && !TIPOS_VEICULO.includes(form.tipo_veiculo) && <option>{form.tipo_veiculo}</option>}
            </select>
          </Campo>
          <Campo rotulo="Ano de fabricação" erro={erros.ano_fabricacao}><input className={t('ano_fabricacao')} inputMode="numeric" maxLength={4} value={form.ano_fabricacao} onChange={(e) => mudar('ano_fabricacao', e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo rotulo="Ano do modelo" erro={erros.ano_modelo}><input className={t('ano_modelo')} inputMode="numeric" maxLength={4} value={form.ano_modelo} onChange={(e) => mudar('ano_modelo', e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo rotulo="RENAVAM" erro={erros.renavam}><input className={t('renavam')} inputMode="numeric" value={form.renavam} onChange={(e) => mudar('renavam', e.target.value)} /></Campo>
          <Campo rotulo="Chassi" erro={erros.chassi}><input className={`${t('chassi')} uppercase`} maxLength={20} value={form.chassi} onChange={(e) => mudar('chassi', e.target.value.toUpperCase())} /></Campo>
        </section>

        <section className="cartao grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold text-slate-800 sm:col-span-2 lg:col-span-4">Operação</h2>
          <Campo rotulo="Tipo de combustível" obrigatorio>
            <select className="campo" value={form.combustivel} onChange={(e) => mudar('combustivel', e.target.value)}>
              {Object.entries(COMBUSTIVEIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Quilometragem atual (km)" obrigatorio erro={erros.km_atual} ajuda={novo ? undefined : 'Para reduzir (ex.: troca de hodômetro), use o ajuste na ficha.'}>
            <input className={t('km_atual')} inputMode="numeric" value={form.km_atual} onChange={(e) => mudar('km_atual', e.target.value.replace(/\D/g, ''))} />
          </Campo>
          <Campo rotulo="Capacidade dos tanques (litros)" erro={erros.capacidade_tanque_l} ajuda="Soma de todos os tanques.">
            <input className={t('capacidade_tanque_l')} inputMode="decimal" value={form.capacidade_tanque_l} onChange={(e) => mudar('capacidade_tanque_l', e.target.value)} />
          </Campo>
          <Campo rotulo="Capacidade de carga (kg)" erro={erros.capacidade_carga_kg}>
            <input className={t('capacidade_carga_kg')} inputMode="decimal" value={form.capacidade_carga_kg} onChange={(e) => mudar('capacidade_carga_kg', e.target.value)} />
          </Campo>
          <Campo rotulo="Troca de óleo a cada (km)" erro={erros.oleo_intervalo_km} ajuda="Sugestão para as próximas trocas deste veículo.">
            <input className={t('oleo_intervalo_km')} inputMode="numeric" value={form.oleo_intervalo_km} onChange={(e) => mudar('oleo_intervalo_km', e.target.value.replace(/\D/g, ''))} />
          </Campo>
          <Campo rotulo="ou a cada (meses)" erro={erros.oleo_intervalo_meses}>
            <input className={t('oleo_intervalo_meses')} inputMode="numeric" value={form.oleo_intervalo_meses} onChange={(e) => mudar('oleo_intervalo_meses', e.target.value.replace(/\D/g, ''))} />
          </Campo>
          <Campo rotulo="Tipo de carroceria"><input className="campo" value={form.tipo_carroceria} onChange={(e) => mudar('tipo_carroceria', e.target.value)} placeholder="Ex.: baú, grade baixa" /></Campo>
          <Campo rotulo="Data de aquisição"><input className="campo" type="date" value={form.data_aquisicao} onChange={(e) => mudar('data_aquisicao', e.target.value)} /></Campo>
          <Campo rotulo="Motorista habitual" ajuda="Opcional; substituições são permitidas.">
            <select className="campo" value={form.motorista_habitual_id} onChange={(e) => mudar('motorista_habitual_id', e.target.value)}>
              <option value="">Nenhum</option>
              {motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome_completo}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Status">
            {original?.status === 'inativo'
              ? <input className="campo" disabled value="Inativo (reative pela ficha)" />
              : <select className="campo" value={form.status} onChange={(e) => mudar('status', e.target.value)}>
                  {(['disponivel', 'em_manutencao', 'indisponivel'] as const).map((s) => <option key={s} value={s}>{NOME_STATUS[s]}</option>)}
                </select>}
          </Campo>
          <div className="flex flex-col gap-3 sm:col-span-2 lg:col-span-4 sm:flex-row sm:gap-8">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={form.bau_refrigerado} onChange={(e) => mudar('bau_refrigerado', e.target.checked)} />Possui baú refrigerado</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={form.sujeito_checklist} onChange={(e) => mudar('sujeito_checklist', e.target.checked)} />Sujeito ao checklist semanal</label>
          </div>
          {form.bau_refrigerado && (
            <>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4" checked={form.refrigeracao_consome_combustivel} onChange={(e) => mudar('refrigeracao_consome_combustivel', e.target.checked)} />A refrigeração consome combustível do veículo</label>
              <Campo rotulo="Alimentação da refrigeração" className="sm:col-span-2"><input className="campo" value={form.alimentacao_refrigeracao} onChange={(e) => mudar('alimentacao_refrigeracao', e.target.value)} placeholder="Ex.: motor próprio a diesel, acoplado ao motor, elétrica" /></Campo>
            </>
          )}
        </section>

        <section className="cartao grid gap-4 p-5 md:grid-cols-2">
          <Campo rotulo="Características operacionais" ajuda="Rotas, carga típica, marcha lenta etc. Ajuda a analisar o consumo.">
            <textarea className="campo" rows={3} maxLength={2000} value={form.caracteristicas_operacionais} onChange={(e) => mudar('caracteristicas_operacionais', e.target.value)} />
          </Campo>
          <Campo rotulo="Observações"><textarea className="campo" rows={3} maxLength={2000} value={form.observacoes} onChange={(e) => mudar('observacoes', e.target.value)} /></Campo>
        </section>

        {novo && <Aviso>As metas de consumo (média esperada em km/l e tolerância) são definidas na ficha do veículo, depois de salvar.</Aviso>}
        {erroGeral && <Aviso tipo="erro">{erroGeral}</Aviso>}
        <div className="flex flex-wrap justify-end gap-2">
          <Link to={novo ? '/veiculos' : `/veiculos/${id}`}><Botao type="button" variante="secundario">Cancelar</Botao></Link>
          <Botao type="submit" carregando={salvando}>{novo ? 'Cadastrar veículo' : 'Salvar alterações'}</Botao>
        </div>
      </form>
    </>
  );
}
