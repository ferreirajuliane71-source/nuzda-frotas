// Página pública do motorista (link fixo, sem login). Mostra só nomes e placas ativas;
// nenhum valor, histórico ou despesa da frota. Tudo é validado pelo banco.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Fuel, ArrowLeft, Camera } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { comprimirFoto, enviarFotoLink } from '../lib/fotos';
import { formatarData, formatarMoeda, lerDecimal } from '../lib/formatos';
import { exibirPlaca } from '../lib/validacoes';
import { Aviso, Botao, Campo, Carregando } from '../componentes/ui';
import { FormChecklist, SelecaoNome, type DadosLink as Dados, type ResultadoChecklist } from './MotoristaChecklist';

type Tela = 'inicio' | 'abastecimento' | 'enviado' | 'checklist' | 'checklist_enviado';

export function Motorista() {
  const { codigo = '' } = useParams();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [tela, setTela] = useState<Tela>('inicio');
  const [resultado, setResultado] = useState<{ placa: string; litros: string; avisos: string[] } | null>(null);
  const [resultadoChecklist, setResultadoChecklist] = useState<ResultadoChecklist | null>(null);
  useEffect(() => {
    supabase.rpc('link_motorista_dados', { p_codigo: codigo })
      .then(({ data, error }) => { if (error) setErro(mensagemErro(error)); else setDados(data as Dados); });
  }, [codigo]);

  return (
    <div className="min-h-screen bg-[#f3f6fa]">
      <header className="bg-gradient-to-b from-nuzda-600 to-nuzda-700 px-4 py-4 text-white">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white"><img src="/mascote-nuzda-128.webp" alt="Mascote Nuzda" className="h-12 w-12 object-contain" /></div>
          <div><div className="text-xs uppercase tracking-wide text-white/80">Frigorífico Nuzda</div><h1 className="text-lg font-bold">Nuzda Frotas · Motorista</h1></div>
        </div>
      </header>
      <main className="mx-auto max-w-md p-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!dados && !erro && <Carregando />}
        {dados && tela === 'inicio' && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">O que você quer registrar?</p>
            <button onClick={() => setTela('abastecimento')} className="cartao flex w-full items-center gap-4 p-5 text-left hover:ring-2 hover:ring-nuzda-300">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-100 text-orange-600"><Fuel className="h-6 w-6" /></span>
              <span><span className="block text-lg font-bold text-slate-900">Registrar abastecimento</span><span className="text-sm text-slate-500">Placa, km, litros, valor e foto do cupom</span></span>
            </button>
            <button onClick={() => setTela('checklist')} className="cartao flex w-full items-center gap-4 p-5 text-left hover:ring-2 hover:ring-nuzda-300">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-100 text-green-700"><ClipboardCheck className="h-6 w-6" /></span>
              <span><span className="block text-lg font-bold text-slate-900">Checklist semanal</span><span className="text-sm text-slate-500">Inspeção do veículo, com fotos</span></span>
            </button>
          </div>
        )}
        {dados && tela === 'abastecimento' && (
          <FormMotorista codigo={codigo} dados={dados} aoVoltar={() => setTela('inicio')}
            aoEnviar={(r) => { setResultado(r); setTela('enviado'); window.scrollTo(0, 0); }} />
        )}
        {dados && tela === 'checklist' && (
          <FormChecklist codigo={codigo} dados={dados} aoVoltar={() => setTela('inicio')}
            aoEnviar={(r) => { setResultadoChecklist(r); setTela('checklist_enviado'); window.scrollTo(0, 0); }} />
        )}
        {tela === 'checklist_enviado' && resultadoChecklist && (
          <div className="cartao space-y-4 p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-green-600" />
            <h2 className="text-xl font-bold text-slate-900">Checklist enviado!</h2>
            <p className="text-slate-600">Placa {resultadoChecklist.placa} · {resultadoChecklist.naoConformes === 0
              ? 'nenhum item não conforme' : `${resultadoChecklist.naoConformes} item(ns) não conforme(s)`}. Obrigado.</p>
            {resultadoChecklist.criticos.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl bg-red-600 p-4 text-left text-sm font-bold text-white" role="alert">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <span>Itens críticos: {resultadoChecklist.criticos.join(', ')}. Comunique o responsável antes de circular.</span>
              </div>
            )}
            {resultadoChecklist.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
            <Aviso>O envio do checklist não autoriza a circulação do veículo. Em caso de dúvida, fale com o responsável pela frota.</Aviso>
            <Botao className="w-full" onClick={() => setTela('inicio')}>Voltar ao início</Botao>
          </div>
        )}
        {tela === 'enviado' && resultado && (
          <div className="cartao space-y-4 p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-green-600" />
            <h2 className="text-xl font-bold text-slate-900">Abastecimento enviado!</h2>
            <p className="text-slate-600">Placa {resultado.placa} · {resultado.litros} litros. Obrigado.</p>
            {resultado.avisos.map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
            <Botao className="w-full" onClick={() => setTela('inicio')}>Voltar ao início</Botao>
          </div>
        )}
      </main>
    </div>
  );
}

function FormMotorista({ codigo, dados, aoVoltar, aoEnviar }:
  { codigo: string; dados: Dados; aoVoltar: () => void; aoEnviar: (r: { placa: string; litros: string; avisos: string[] }) => void }) {
  // identificador do envio: se a internet cair e ele tocar de novo, o banco não duplica
  const [codigoEnvio] = useState(() => crypto.randomUUID());
  const [f, setF] = useState({ motorista: '', veiculo: '', data: dados.hoje, km: '', litros: '', preco: '', posto: '', cheio: true, obs: '' });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroEnvio, setErroEnvio] = useState('');
  const [enviando, setEnviando] = useState(false);
  // foto do comprovante: OBRIGATÓRIA no link (decisão de 17/12/2026)
  const [foto, setFoto] = useState<{ blob: Blob; previa: string } | null>(null);
  const [preparandoFoto, setPreparandoFoto] = useState(false);
  const [fotoEnviada, setFotoEnviada] = useState<{ blob: Blob; caminho: string } | null>(null);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.previa); }, [foto]);
  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setPreparandoFoto(true); setErros((x) => ({ ...x, foto: '' }));
    try {
      const blob = await comprimirFoto(arquivo, 200);
      setFoto({ blob, previa: URL.createObjectURL(blob) });
    } catch (e) {
      setErros((x) => ({ ...x, foto: (e as Error).message }));
    } finally {
      setPreparandoFoto(false);
    }
  }
  const litros = lerDecimal(f.litros);
  const preco = lerDecimal(f.preco);
  const total = litros && preco && !Number.isNaN(litros) && !Number.isNaN(preco) ? Math.round(litros * preco * 100) / 100 : null;
  const minimo = (() => { const d = new Date(`${dados.hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10); })();

  async function enviar() {
    const e: Record<string, string> = {};
    if (!f.motorista) e.motorista = 'Escolha o seu nome.';
    if (!f.veiculo) e.veiculo = 'Escolha a placa.';
    if (!f.data || f.data > dados.hoje || f.data < minimo) e.data = 'A data deve ser de hoje ou dos últimos 7 dias.';
    if (!f.km) e.km = 'Informe a quilometragem do painel.';
    if (litros == null || Number.isNaN(litros) || litros <= 0) e.litros = 'Informe os litros. Ex.: 250,5';
    if (preco == null || Number.isNaN(preco) || preco <= 0) e.preco = 'Informe o valor por litro. Ex.: 6,19';
    if (!foto) e.foto = 'Tire a foto do comprovante do abastecimento.';
    setErros(e);
    if (Object.keys(e).length || !foto) return;
    setEnviando(true); setErroEnvio('');
    let caminho = fotoEnviada?.blob === foto.blob ? fotoEnviada.caminho : '';
    if (!caminho) {
      try {
        caminho = await enviarFotoLink(codigo, codigoEnvio, foto.blob);
        setFotoEnviada({ blob: foto.blob, caminho });
      } catch (err) {
        setEnviando(false);
        setErroEnvio(`${(err as Error).message} Nada foi perdido: confira e toque em Enviar de novo.`);
        return;
      }
    }
    const { data, error } = await supabase.rpc('link_registrar_abastecimento', {
      p_codigo: codigo, p_codigo_envio: codigoEnvio, p_motorista_id: f.motorista, p_veiculo_id: f.veiculo, p_data: f.data,
      p_km: Number(f.km), p_litros: litros, p_valor_litro: preco, p_posto: f.posto.trim() || null, p_tanque_cheio: f.cheio,
      p_observacoes: f.obs.trim() || null, p_comprovante: caminho,
    });
    setEnviando(false);
    if (error) { setErroEnvio(`${mensagemErro(error)} Nada foi perdido: confira e toque em Enviar de novo.`); return; }
    const placa = exibirPlaca(dados.veiculos.find((v) => v.id === f.veiculo)?.placa ?? '');
    aoEnviar({ placa, litros: f.litros, avisos: (data as { avisos: string[] }).avisos ?? [] });
  }

  const grande = 'campo py-3 text-base';
  return (
    <div className="space-y-4">
      <button onClick={aoVoltar} className="flex items-center gap-1 text-sm font-medium text-nuzda-700"><ArrowLeft className="h-4 w-4" />Voltar</button>
      <h2 className="text-xl font-bold text-slate-900">Registrar abastecimento</h2>
      <div className="cartao space-y-4 p-4">
        <SelecaoNome motoristas={dados.motoristas} valor={f.motorista} aoMudar={(v) => setF({ ...f, motorista: v })} erro={erros.motorista} />
        <Campo rotulo="Placa" obrigatorio erro={erros.veiculo}>
          <select className={grande} value={f.veiculo} onChange={(e) => setF({ ...f, veiculo: e.target.value })}>
            <option value="">Escolha a placa</option>
            {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{exibirPlaca(v.placa)} — {v.modelo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Data" obrigatorio erro={erros.data} ajuda={f.data === dados.hoje ? 'Hoje' : formatarData(f.data)}>
          <input type="date" className={grande} min={minimo} max={dados.hoje} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Km do painel" obrigatorio erro={erros.km}>
          <input className={grande} inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, '').slice(0, 7) })} />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Litros" obrigatorio erro={erros.litros}>
            <input className={grande} inputMode="decimal" value={f.litros} onChange={(e) => setF({ ...f, litros: e.target.value })} placeholder="0,00" />
          </Campo>
          <Campo rotulo="Valor por litro" obrigatorio erro={erros.preco}>
            <input className={grande} inputMode="decimal" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} placeholder="0,00" />
          </Campo>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 text-center text-sm text-slate-600">Total: <b className="text-lg text-slate-900">{total != null ? formatarMoeda(total) : '—'}</b></div>
        <Campo rotulo="Posto">
          <input className={grande} maxLength={120} value={f.posto} onChange={(e) => setF({ ...f, posto: e.target.value })} />
        </Campo>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Encheu o tanque?</legend>
          <div className="grid grid-cols-2 gap-2">
            {([[true, 'Sim, tanque cheio'], [false, 'Não, parcial']] as const).map(([v, n]) => (
              <button key={n} type="button" aria-pressed={f.cheio === v} onClick={() => setF({ ...f, cheio: v })}
                className={`rounded-xl border-2 px-3 py-3 text-sm font-semibold ${f.cheio === v ? 'border-nuzda-600 bg-nuzda-50 text-nuzda-800' : 'border-slate-200 bg-white text-slate-600'}`}>{n}</button>
            ))}
          </div>
        </fieldset>
        <Campo rotulo="Observações">
          <textarea className="campo text-base" rows={2} maxLength={1000} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} />
        </Campo>
        <div>
          <span className="rotulo">Foto do comprovante<span className="text-red-600" aria-hidden="true"> *</span></span>
          {foto && <img src={foto.previa} alt="Foto do comprovante" className="mb-2 max-h-64 w-full rounded-xl border border-slate-200 object-contain" />}
          <label className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-4 text-base font-semibold ${erros.foto ? 'border-red-400 bg-red-50 text-red-700' : 'border-nuzda-300 bg-nuzda-50 text-nuzda-800'}`}>
            <Camera className="h-5 w-5" />
            {preparandoFoto ? 'Preparando a foto…' : foto ? 'Trocar foto' : 'Tirar foto do comprovante'}
            <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto do comprovante"
              disabled={preparandoFoto || enviando} onChange={(e) => { void escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {erros.foto ? <span className="mt-1 block text-xs text-red-600" role="alert">{erros.foto}</span>
            : <span className="mt-1 block text-xs text-slate-500">Obrigatória. Fotografe o cupom inteiro, com valor e litros legíveis.</span>}
        </div>
      </div>
      {erroEnvio && <Aviso tipo="erro">{erroEnvio}</Aviso>}
      <Botao className="w-full py-4 text-lg" carregando={enviando} disabled={enviando || preparandoFoto} onClick={enviar}>Enviar abastecimento</Botao>
    </div>
  );
}
