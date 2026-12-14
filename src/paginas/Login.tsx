import { useState, type FormEvent } from 'react';
import { supabase, configurado } from '../lib/supabase';
import { mensagemErro } from '../lib/erros';
import { Aviso, Botao, Campo } from '../componentes/ui';

export function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEnviando(false);
    if (error) setErro(mensagemErro(error));
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-nuzda-700 via-nuzda-600 to-nuzda-500 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/mascote-nuzda.webp" alt="Mascote Nuzda" className="h-48 w-48 object-contain" />
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-nuzda-700">NUZDA FROTAS</h1>
          <p className="text-sm text-slate-500">Gestão Inteligente de Frota</p>
        </div>
        {!configurado && <div className="mb-4"><Aviso tipo="erro">Sistema sem configuração do banco (variáveis VITE_SUPABASE_*).</Aviso></div>}
        <form onSubmit={entrar} className="space-y-4">
          <Campo rotulo="E-mail">
            <input className="campo" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Campo>
          <Campo rotulo="Senha">
            <input className="campo" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </Campo>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <Botao type="submit" carregando={enviando} className="w-full">Entrar</Botao>
        </form>
        <p className="mt-5 text-center text-xs text-slate-400">Esqueceu a senha? Peça à administradora do sistema.</p>
      </div>
    </div>
  );
}
