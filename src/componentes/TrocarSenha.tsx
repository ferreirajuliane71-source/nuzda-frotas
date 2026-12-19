import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { mensagemErro } from '../lib/erros';
import { Aviso, Botao, Campo, Modal } from './ui';
import { useNotificar } from './notificacoes';

/** Cada usuário troca a própria senha. Confere a senha atual antes, no servidor de login. */
export function TrocarSenha({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const { sessao } = useAuth();
  const notificar = useNotificar();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const fechar = () => { setAtual(''); setNova(''); setRepetir(''); setErro(''); aoFechar(); };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (nova.length < 8) return setErro('A nova senha precisa ter pelo menos 8 caracteres.');
    if (nova !== repetir) return setErro('A confirmação não confere com a nova senha.');
    if (nova === atual) return setErro('A nova senha precisa ser diferente da atual.');
    const email = sessao?.user.email;
    if (!email) return setErro('Faça login novamente.');
    setSalvando(true);
    const { error: erroAtual } = await supabase.auth.signInWithPassword({ email, password: atual });
    if (erroAtual) { setSalvando(false); return setErro('Senha atual incorreta.'); }
    const { error } = await supabase.auth.updateUser({ password: nova });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    notificar('sucesso', 'Senha alterada. Use a nova senha no próximo acesso.');
    fechar();
  };

  return (
    <Modal titulo="Trocar minha senha" aberto={aberto} aoFechar={fechar} largura="max-w-md">
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Senha atual" obrigatorio>
          <input type="password" className="campo" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} required />
        </Campo>
        <Campo rotulo="Nova senha" obrigatorio ajuda="Mínimo 8 caracteres.">
          <input type="password" className="campo" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} required />
        </Campo>
        <Campo rotulo="Repita a nova senha" obrigatorio>
          <input type="password" className="campo" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} required />
        </Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={fechar}>Cancelar</Botao>
          <Botao type="submit" carregando={salvando}>Salvar nova senha</Botao>
        </div>
      </form>
    </Modal>
  );
}
