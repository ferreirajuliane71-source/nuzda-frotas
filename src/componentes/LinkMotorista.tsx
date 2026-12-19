// Link fixo dos motoristas (sem login): aparece em Abastecimentos e em Checklists semanais.
import { useEffect, useState } from 'react';
import { Copy, RefreshCw, Smartphone } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { Aviso, Botao, Carregando } from './ui';
import { useNotificar } from './notificacoes';

export function LinkMotorista() {
  const notificar = useNotificar();
  const { pode } = useAuth();
  const [codigo, setCodigo] = useState<string | null>(null);
  const [trocando, setTrocando] = useState(false);
  useEffect(() => {
    supabase.from('link_motorista').select('codigo').maybeSingle().then(({ data }) => setCodigo(data?.codigo ?? null));
  }, []);
  const url = codigo ? `${window.location.origin}/m/${codigo}` : '';
  async function trocar() {
    if (!window.confirm('Trocar o código desativa o link atual. Os motoristas vão precisar do link novo. Continuar?')) return;
    setTrocando(true);
    const { data, error } = await supabase.rpc('trocar_link_motorista');
    setTrocando(false);
    if (error) { notificar('erro', mensagemErro(error)); return; }
    setCodigo(data as string);
    notificar('sucesso', 'Código trocado. Envie o link novo aos motoristas.');
  }
  if (!pode('administradora', 'gestor')) return <Aviso tipo="erro">Sem permissão.</Aviso>;
  return (
    <div className="cartao max-w-3xl space-y-4 p-5">
      <div className="flex items-center gap-3"><Smartphone className="h-6 w-6 text-nuzda-600" /><h2 className="text-lg font-bold text-slate-900">Link fixo dos motoristas</h2></div>
      <p className="text-sm text-slate-600">O motorista abre este link no celular, sem login, escolhe o nome e a placa e registra o
        <b> abastecimento</b> ou o <b>checklist semanal</b> (um link só para os dois). Quem tem o link só vê nomes e placas ativas; não vê valores nem histórico.</p>
      {codigo ? (
        <div className="flex flex-wrap items-center gap-2">
          <input className="campo flex-1 font-mono text-xs" readOnly value={url} aria-label="Endereço do link do motorista" onFocus={(e) => e.target.select()} />
          <Botao variante="secundario" icone={<Copy className="h-4 w-4" />} onClick={() => navigator.clipboard.writeText(url).then(() => notificar('sucesso', 'Link copiado.'))}>Copiar</Botao>
        </div>
      ) : <Carregando />}
      <Aviso tipo="alerta">Se o link for parar com alguém de fora da empresa, troque o código. O link antigo deixa de funcionar na hora.</Aviso>
      <Botao variante="perigo" icone={<RefreshCw className="h-4 w-4" />} carregando={trocando} onClick={trocar}>Trocar código do link</Botao>
    </div>
  );
}
