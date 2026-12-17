// Nomes exibidos para os códigos gravados no banco.

export const COMBUSTIVEIS: Record<string, string> = {
  diesel_s10: 'Diesel S10', diesel_s500: 'Diesel S500', gasolina: 'Gasolina', etanol: 'Etanol', gnv: 'GNV',
  arla32: 'Arla 32', outro: 'Outro',
};

export const TIPOS_DIVERGENCIA: Record<string, string> = {
  consumo_acima: 'Consumo acima da tolerância',
  consumo_incompativel: 'Consumo incompatível com a distância',
  acima_capacidade: 'Acima da capacidade do tanque',
  km_inferior: 'Km menor que o registro anterior',
  repetido_curto: 'Abastecimentos em curto intervalo',
  duplicidade: 'Possível duplicidade',
  preco_diferente: 'Valor por litro fora do padrão',
  total_incompativel: 'Total diferente de litros × preço',
  queda_eficiencia: 'Queda da eficiência de consumo',
};

export const STATUS_DIVERGENCIA: Record<string, string> = {
  aguardando_analise: 'Aguardando análise', em_investigacao: 'Em investigação', justificado: 'Justificado',
  corrigido: 'Corrigido', encerrado: 'Encerrado',
};

export const SERVICOS_PNEU: Record<string, string> = {
  compra: 'Compra', substituicao: 'Substituição', recapagem: 'Recapagem', rodizio: 'Rodízio', conserto: 'Conserto',
  borracharia: 'Borracharia', alinhamento: 'Alinhamento', balanceamento: 'Balanceamento', descarte: 'Descarte',
};

export const CATEGORIAS_MANUTENCAO: Record<string, string> = {
  motor: 'Motor', freios: 'Freios', suspensao: 'Suspensão', eletrico: 'Sistema elétrico', transmissao: 'Transmissão',
  direcao: 'Direção', pneus: 'Pneus', arrefecimento: 'Arrefecimento', lubrificacao: 'Lubrificação', carroceria: 'Carroceria',
  bau: 'Baú', refrigeracao: 'Sistema de refrigeração', outros: 'Outros',
};

export const ORIGENS_MANUTENCAO: Record<string, string> = {
  checklist: 'Checklist semanal', motorista: 'Solicitação do motorista', programada: 'Manutenção programada',
  gestor: 'Identificação do gestor', divergencia_combustivel: 'Divergência de combustível', outra: 'Outra origem',
};

export const PRIORIDADES: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta', critica: 'Crítica' };

export const STATUS_MANUTENCAO: Record<string, string> = {
  pendente: 'Pendente', em_analise: 'Em análise', programada: 'Programada', em_manutencao: 'Em manutenção',
  concluida: 'Concluída', cancelada: 'Cancelada',
};

export const CATEGORIAS_OUTRAS: Record<string, string> = {
  ipva: 'IPVA', licenciamento: 'Licenciamento', pedagio: 'Pedágio', multa: 'Multa', estacionamento: 'Estacionamento',
  lavagem: 'Lavagem', documentacao: 'Documentação', outra: 'Outra',
};

export const ORIGENS_LEITURA: Record<string, string> = {
  abastecimento: 'Abastecimento', troca_oleo: 'Troca de óleo', pneus: 'Pneus', manutencao: 'Manutenção', checklist: 'Checklist',
  administrativa: 'Atualização administrativa', inicio_mes: 'Início do mês', fim_mes: 'Fim do mês', cadastro: 'Cadastro do veículo',
  ajuste: 'Ajuste autorizado',
};

export const CATEGORIAS_DESPESA: Record<string, string> = {
  combustivel: 'Combustíveis', troca_oleo: 'Troca de óleo', filtros: 'Filtros', pneus: 'Pneus', recapagem: 'Recapagens',
  borracharia: 'Borracharia', manutencao_preventiva: 'Manutenção preventiva', manutencao_corretiva: 'Manutenção corretiva',
  seguros: 'Seguros', outras: 'Outras despesas',
};

export type CorSinal = 'verde' | 'amarelo' | 'vermelho' | 'cinza';
export const TEXTO_SINAL: Record<CorSinal, string> = { verde: 'Dentro do esperado', amarelo: 'Atenção', vermelho: 'Acima do limite', cinza: 'Dados insuficientes' };

export const STATUS_PENDENCIA: Record<string, string> = {
  aguardando_analise: 'Aguardando análise', em_analise: 'Em análise', em_manutencao: 'Em manutenção',
  resolvida: 'Resolvida', descartada: 'Descartada',
};
export const RESPOSTAS_CHECKLIST: Record<string, string> = { conforme: 'Conforme', nao_conforme: 'Não conforme', nao_se_aplica: 'Não se aplica' };
export const SINAL_CHECKLIST: Record<string, string> = {
  verde: 'Sem problemas', amarelo: 'Não conforme (não crítico)', vermelho: 'Item crítico', cinza: 'Não enviado', dispensado: 'Dispensado',
};
/** Andamento do checklist, calculado no banco a partir das pendências que ele gerou */
export const ANDAMENTO_CHECKLIST: Record<string, string> = { em_analise: 'Em análise', programado: 'Programado', realizado: 'Realizado' };
export const COR_ANDAMENTO: Record<string, 'amarelo' | 'azul' | 'verde'> = { em_analise: 'amarelo', programado: 'azul', realizado: 'verde' };
