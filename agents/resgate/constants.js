export const STAGES = Object.freeze({
  ABERTURA:            "ABERTURA",
  APROFUNDAMENTO:      "APROFUNDAMENTO",
  QUALIFICACAO:        "QUALIFICACAO",
  EXPLORACAO:          "EXPLORACAO",
  OBJECAO:             "OBJECAO",
  FINALIZACAO:         "FINALIZACAO",
  FINALIZACAO_SNOOZE:  "FINALIZACAO_SNOOZE",
  MOTIVO_DESISTENCIA:  "MOTIVO_DESISTENCIA",
  ENCERRADO:           "ENCERRADO",
  POS_FINALIZACAO:     "POS_FINALIZACAO",
  STANDBY:             "STANDBY",
  // ── Estágios POS (sub-estados do retorno) ──
  POS_ECO:             "POS_ECO",            // eco de cortesia pós-encerramento
  POS_SNOOZE_ATIVO:    "POS_SNOOZE_ATIVO",   // voltou antes do prazo do snooze
  POS_RETORNO_FRIO:    "POS_RETORNO_FRIO",   // voltou após desistência/encerramento
  POS_POS_VENDA:       "POS_POS_VENDA",      // voltou após FINALIZACAO com sucesso
  POS_REQUALIFICACAO:  "POS_REQUALIFICACAO", // interesse real + dados faltantes
  POS_REENTRADA:       "POS_REENTRADA",      // interesse real + dados completos
  // ── Estágios auxiliares ──
  DESQUALIFICACAO:     "DESQUALIFICACAO",
  NON_SALES:           "NON_SALES",
  SUPPORT:             "SUPPORT",
});

/**
 * Estágios terminais: após eles, o orchestrator transita
 * automaticamente para POS_FINALIZACAO na próxima persistência.
 */
export const TERMINAL_STAGES = Object.freeze(new Set([
  STAGES.FINALIZACAO,
  STAGES.FINALIZACAO_SNOOZE,
  STAGES.ENCERRADO,
  STAGES.DESQUALIFICACAO,
]));

export function isTerminal(stage) {
  return TERMINAL_STAGES.has(stage);
}

/**
 * Estágios dentro do cluster POS que representam conversa ativa retomada.
 * Quando o lead transita para fora deste Set, handleDealRevival() dispara.
 */
export const POS_ACTIVE_STAGES = Object.freeze(new Set([
  STAGES.POS_FINALIZACAO,
  STAGES.POS_ECO,
  STAGES.POS_SNOOZE_ATIVO,
  STAGES.POS_RETORNO_FRIO,
  STAGES.POS_POS_VENDA,
  STAGES.POS_REQUALIFICACAO,
  STAGES.POS_REENTRADA,
]));

export function isPosStage(stage) {
  return POS_ACTIVE_STAGES.has(stage);
}

// =============================================================================
// SESSION STATUS
// =============================================================================

export const SESSION_STATUS = Object.freeze({
  ACTIVE:          "ACTIVE",
  FINALIZING:      "FINALIZING",
  SNOOZE:          "SNOOZE",
  CLOSED:          "CLOSED",
  POS:             "POS",
  NON_SALES:       "NON_SALES",
  DESQUALIFICACAO: "DESQUALIFICACAO",
});

export function stageToSessionStatus(stage) {
  if (stage === STAGES.FINALIZACAO)          return SESSION_STATUS.FINALIZING;
  if (stage === STAGES.FINALIZACAO_SNOOZE)   return SESSION_STATUS.SNOOZE;
  if (stage === STAGES.ENCERRADO)            return SESSION_STATUS.CLOSED;
  if (stage === STAGES.OBJECAO)              return SESSION_STATUS.ACTIVE;
  if (stage === STAGES.MOTIVO_DESISTENCIA)   return SESSION_STATUS.ACTIVE;
  if (stage === STAGES.NON_SALES)            return SESSION_STATUS.NON_SALES;
  if (stage === STAGES.DESQUALIFICACAO)      return SESSION_STATUS.DESQUALIFICACAO;
  // ── POS cluster ──
  if (stage === STAGES.POS_FINALIZACAO)      return SESSION_STATUS.POS;
  if (stage === STAGES.POS_ECO)              return SESSION_STATUS.POS;
  if (stage === STAGES.POS_SNOOZE_ATIVO)     return SESSION_STATUS.POS;
  if (stage === STAGES.POS_RETORNO_FRIO)     return SESSION_STATUS.POS;
  if (stage === STAGES.POS_POS_VENDA)        return SESSION_STATUS.POS;
  // requalificacao e reentrada são ativos de verdade
  if (stage === STAGES.POS_REQUALIFICACAO)   return SESSION_STATUS.ACTIVE;
  if (stage === STAGES.POS_REENTRADA)        return SESSION_STATUS.ACTIVE;
  return SESSION_STATUS.ACTIVE;
}

export function getMissingFields(primary = {}, secondary = {}) {
  const merged = { ...secondary, ...primary };
  const missing = [];

  if (!merged.dores_principais && !merged.dor)                   missing.push("dores_principais");
  if (!merged.imobiliaria_ou_corretor)                           missing.push("imobiliaria_ou_corretor");
  if (!merged.quantidade_de_usuarios)                            missing.push("quantidade_de_usuarios");
  if (!merged.possui_site && merged.possui_site !== "N/A")       missing.push("possui_site");
  if (!merged.timeline)                                          missing.push("timeline");

  return missing;
}

// =============================================================================
// LIMITES
// =============================================================================

export const RESGATE_LIMITS = Object.freeze({
  MAX_ABERTURA_TURNS:       4,
  MAX_APROFUNDAMENTO_TURNS: 4,
  MAX_SDR_TURNS:            8,
  MAX_DUVIDAS_TURNS:        6,
  MAX_STRIKES:              3,
});

// =============================================================================
// SETS DE CONTROLE PARA PROMPT ASSEMBLER
// =============================================================================

export const CONSULTOR_STAGES = Object.freeze(new Set([
  STAGES.FINALIZACAO,
]));

export function hasMinimumQualification(dadosRD = {}) {
  const fields = [
    "cenario_principal", "dor", "tipo_lead", "timeline", "site"
  ];
  return fields.some(field => !!dadosRD[field]);
}