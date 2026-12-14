// Traduz erros do banco/servidor em mensagens compreensíveis.
interface ErroBanco { message?: string; code?: string; details?: string | null }

const RESTRICOES: Record<string, string> = {
  veiculos_placa_key: 'Já existe um veículo com esta placa.',
  veiculos_placa_check: 'Placa inválida. Use o formato ABC1234 ou ABC1D23.',
  veiculos_renavam_key: 'Já existe um veículo com este RENAVAM.',
  veiculos_renavam_check: 'RENAVAM inválido (9 a 11 números).',
  veiculos_chassi_key: 'Já existe um veículo com este chassi.',
  veiculos_chassi_check: 'Chassi inválido (17 caracteres, sem I, O e Q).',
  veiculos_anos_ck: 'O ano do modelo deve ser igual ou um ano depois do ano de fabricação.',
  motoristas_nome_unico: 'Já existe um motorista com este nome.',
  motoristas_cnh_numero_key: 'Já existe um motorista com esta CNH.',
  motoristas_cnh_numero_check: 'Número da CNH inválido (11 números).',
  motoristas_telefone_check: 'Telefone inválido. Informe DDD + número.',
  motoristas_email_check: 'E-mail inválido.',
  metas_minima_ck: 'A média mínima não pode ser maior que a média esperada.',
};

export function mensagemErro(e: unknown): string {
  if (!e) return 'Erro desconhecido.';
  if (typeof e === 'string') return e;
  const err = e as ErroBanco;
  const msg = err.message ?? String(e);
  for (const [restricao, texto] of Object.entries(RESTRICOES)) {
    if (msg.includes(restricao)) return texto;
  }
  if (err.code === '42501' || /permission denied|row-level security/i.test(msg)) {
    return 'Você não tem permissão para esta ação.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    return 'Sem conexão com o servidor. Verifique a internet; nada foi salvo.';
  }
  if (/JWT|session|refresh token/i.test(msg)) return 'Sua sessão expirou. Entre novamente.';
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/check constraint/i.test(msg)) return 'Algum valor está fora do permitido. Confira os campos.';
  return msg;
}
