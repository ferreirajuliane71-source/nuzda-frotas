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
    <div className="flex min-h-full items-center justify-center bg-[radial-gradient(ellipse_at_top,#123667_0%,#081428_65%)] p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-painel p-7 shadow-2xl shadow-black/40">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-44 w-44 items-center justify-center rounded-full bg-[#fff] ring-4 ring-nuzda-600/40"><img src="/mascote-nuzda.webp" alt="Mascote Nuzda" className="h-40 w-40 object-contain" /></div>
          <div className="eyebrow mt-4">Frigorífico Nuzda</div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">NUZDA FROTAS</h1>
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
