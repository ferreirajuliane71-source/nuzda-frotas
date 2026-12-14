import { useEffect } from 'react';
import { useBlocker } from 'react-router';

/** Avisa antes de sair da página (ou fechar o navegador) com alterações não salvas */
export function useAvisoSaida(alterado: boolean) {
  useEffect(() => {
    if (!alterado) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [alterado]);

  const bloqueio = useBlocker(({ currentLocation, nextLocation }) =>
    alterado && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (bloqueio.state === 'blocked') {
      if (window.confirm('Há alterações não salvas. Deseja sair mesmo assim e perder as alterações?')) bloqueio.proceed();
      else bloqueio.reset();
    }
  }, [bloqueio]);
}
