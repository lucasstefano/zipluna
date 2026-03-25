/**
 * agents/resgate/stageCalculator.js — V8.0 (POS cluster expandido)
 *
 * FLUXO V8.0:
 *
 *   ABERTURA → APROFUNDAMENTO → QUALIFICACAO / EXPLORACAO / FINALIZACAO
 *
 *   Saída negativa (qualquer estágio ativo):
 *     → OBJECAO → FINALIZACAO_SNOOZE | MOTIVO_DESISTENCIA → ENCERRADO
 *
 *   Estágios terminais → POS_FINALIZACAO (cluster POS)
 *
 *   CLUSTER POS:
 *     POS_FINALIZACAO (triagem)
 *       ├── ECO_SIGNAL             → POS_ECO (one-shot)
 *       ├── desfecho: sucesso      → POS_POS_VENDA
 *       ├── desfecho: snooze       → POS_SNOOZE_ATIVO
 *       └── desfecho: desistência  → POS_RETORNO_FRIO
 *
 *     POS_SNOOZE_ATIVO / POS_RETORNO_FRIO
 *       ├── dados completos        → POS_REENTRADA
 *       └── dados faltantes        → POS_REQUALIFICACAO
 *
 *     POS_REQUALIFICACAO → EXPLORACAO | FINALIZACAO | OBJECAO
 *     POS_REENTRADA      → APROFUNDAMENTO | EXPLORACAO | FINALIZACAO | OBJECAO
 *     POS_POS_VENDA      → SUPPORT | FINALIZACAO
 *     POS_ECO            → POS_FINALIZACAO (próxima mensagem)
 */

import { STAGES, RESGATE_LIMITS } from "./constants.js";

export function calculate({ currentStage, decision }) {
  const routeTag = decision?.route_tag || "";
  const signals  = decision?.signals   || {};

  // ══════════════════════════════════════════════════════════════
  // Estágios auxiliares — qualquer origem, prioridade máxima
  // ══════════════════════════════════════════════════════════════
  if (routeTag === "DESQUALIFICACAO") return STAGES.DESQUALIFICACAO;
  if (routeTag === "NON_SALES")       return STAGES.NON_SALES;
  if (routeTag === "SUPPORT")         return STAGES.SUPPORT;
  if (routeTag === "STANDBY")         return STAGES.STANDBY;

  // ══════════════════════════════════════════════════════════════
  // POS_ECO — one-shot. Qualquer nova mensagem volta para POS_FINALIZACAO.
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_ECO) {
    return STAGES.POS_FINALIZACAO;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_FINALIZACAO — triagem central do cluster POS
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_FINALIZACAO) {

    // Auxiliares
    if (routeTag === "NON_SALES")       return STAGES.NON_SALES;
    if (routeTag === "SUPPORT")         return STAGES.SUPPORT;
    if (routeTag === "DESQUALIFICACAO") return STAGES.DESQUALIFICACAO;
    if (routeTag === "STANDBY")         return STAGES.STANDBY;

    // Eco de cortesia
    if (signals.ECO_SIGNAL || routeTag === "POS_ECO")
      return STAGES.POS_ECO;

    // Sem interesse real — aguarda próxima mensagem
    if (!signals.RETURN_INTEREST_SIGNAL)
      return STAGES.POS_FINALIZACAO;

    // route_tag explícito tem prioridade sobre inferência
    if (routeTag === "POS_POS_VENDA")      return STAGES.POS_POS_VENDA;
    if (routeTag === "POS_SNOOZE_ATIVO")   return STAGES.POS_SNOOZE_ATIVO;
    if (routeTag === "POS_RETORNO_FRIO")   return STAGES.POS_RETORNO_FRIO;
    if (routeTag === "POS_REENTRADA")      return STAGES.POS_REENTRADA;
    if (routeTag === "POS_REQUALIFICACAO") return STAGES.POS_REQUALIFICACAO;

    // Inferência pelo desfecho anterior
    const tipoDesfecho = decision?.desfecho_anterior?.tipo || null;
    if (tipoDesfecho === "sucesso")            return STAGES.POS_POS_VENDA;
    if (tipoDesfecho === "snooze_reagendado")  return STAGES.POS_SNOOZE_ATIVO;
    if (tipoDesfecho === "desistencia")        return STAGES.POS_RETORNO_FRIO;
    if (tipoDesfecho === "snooze_longo_perda") return STAGES.POS_RETORNO_FRIO;

    // Fallback seguro
    return STAGES.POS_RETORNO_FRIO;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_SNOOZE_ATIVO — lead voltou antes do prazo do snooze
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_SNOOZE_ATIVO) {
    if (routeTag === "POS_REENTRADA"      || routeTag === "go_pos_reentrada")      return STAGES.POS_REENTRADA;
    if (routeTag === "POS_REQUALIFICACAO" || routeTag === "go_pos_requalificacao") return STAGES.POS_REQUALIFICACAO;
    if (routeTag === "OBJECAO"            || signals.NO_INTEREST_SIGNAL)           return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                                         return STAGES.MOTIVO_DESISTENCIA;
    if (routeTag === "NON_SALES")                                                  return STAGES.NON_SALES;
    if (routeTag === "SUPPORT")                                                    return STAGES.SUPPORT;
    return STAGES.POS_SNOOZE_ATIVO;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_RETORNO_FRIO — lead voltou após encerramento/desistência
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_RETORNO_FRIO) {
    if (routeTag === "POS_REENTRADA"      || routeTag === "go_pos_reentrada")      return STAGES.POS_REENTRADA;
    if (routeTag === "POS_REQUALIFICACAO" || routeTag === "go_pos_requalificacao") return STAGES.POS_REQUALIFICACAO;
    if (routeTag === "OBJECAO"            || signals.NO_INTEREST_SIGNAL)           return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                                         return STAGES.MOTIVO_DESISTENCIA;
    if (routeTag === "NON_SALES")                                                  return STAGES.NON_SALES;
    if (routeTag === "SUPPORT")                                                    return STAGES.SUPPORT;
    return STAGES.POS_RETORNO_FRIO;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_REQUALIFICACAO — coletando dados antes de avançar
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_REQUALIFICACAO) {
    if (routeTag === "POS_REENTRADA"   || routeTag === "go_pos_reentrada")   return STAGES.POS_REENTRADA;
    if (routeTag === "EXPLORACAO"      || signals.HAS_DOUBTS_SIGNAL)         return STAGES.EXPLORACAO;
    if (routeTag === "FINALIZACAO"     || signals.FORWARD_ACCEPTED_SIGNAL)   return STAGES.FINALIZACAO;
    if (routeTag === "OBJECAO"         || signals.NO_INTEREST_SIGNAL)        return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                                   return STAGES.MOTIVO_DESISTENCIA;
    if (routeTag === "NON_SALES")                                            return STAGES.NON_SALES;
    if (routeTag === "SUPPORT")                                              return STAGES.SUPPORT;
    // auto-advance quando orchestrator detecta campos zerados
    if (decision?.pos_requalificacao_completa === true)                      return STAGES.POS_REENTRADA;
    return STAGES.POS_REQUALIFICACAO;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_REENTRADA — dados completos, reconectar e avançar
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_REENTRADA) {
    if (routeTag === "APROFUNDAMENTO"  || signals.DOR_CONFIRMADA_SIGNAL)     return STAGES.APROFUNDAMENTO;
    if (routeTag === "EXPLORACAO"      || signals.HAS_DOUBTS_SIGNAL)         return STAGES.EXPLORACAO;
    if (routeTag === "FINALIZACAO"     || signals.FORWARD_ACCEPTED_SIGNAL)   return STAGES.FINALIZACAO;
    if (routeTag === "OBJECAO"         || signals.NO_INTEREST_SIGNAL)        return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                                   return STAGES.MOTIVO_DESISTENCIA;
    if (routeTag === "NON_SALES")                                            return STAGES.NON_SALES;
    if (routeTag === "SUPPORT")                                              return STAGES.SUPPORT;
    return STAGES.POS_REENTRADA;
  }

  // ══════════════════════════════════════════════════════════════
  // POS_POS_VENDA — lead que já foi finalizado com sucesso e voltou
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.POS_POS_VENDA) {
    if (routeTag === "SUPPORT")     return STAGES.SUPPORT;
    if (routeTag === "FINALIZACAO") return STAGES.FINALIZACAO;
    if (routeTag === "NON_SALES")   return STAGES.NON_SALES;
    return STAGES.POS_POS_VENDA;
  }

  // ══════════════════════════════════════════════════════════════
  // ABERTURA → APROFUNDAMENTO | OBJECAO | MOTIVO_DESISTENCIA
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.ABERTURA) {
    if (routeTag === "APROFUNDAMENTO" || signals.DOR_CONFIRMADA_SIGNAL)
      return STAGES.APROFUNDAMENTO;
    if (routeTag === "OBJECAO" || signals.NO_INTEREST_SIGNAL)
      return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")
      return STAGES.MOTIVO_DESISTENCIA;
    return STAGES.ABERTURA;
  }

  // ══════════════════════════════════════════════════════════════
  // APROFUNDAMENTO → QUALIFICACAO | EXPLORACAO | FINALIZACAO | OBJECAO
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.APROFUNDAMENTO) {
    if (routeTag === "QUALIFICACAO")                                    return STAGES.QUALIFICACAO;
    if (routeTag === "EXPLORACAO" || signals.HAS_DOUBTS_SIGNAL)         return STAGES.EXPLORACAO;
    if (routeTag === "FINALIZACAO" || signals.FORWARD_ACCEPTED_SIGNAL)  return STAGES.FINALIZACAO;
    if (routeTag === "OBJECAO"  || signals.NO_INTEREST_SIGNAL)          return STAGES.OBJECAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                              return STAGES.MOTIVO_DESISTENCIA;
    if (decision?.aprofundamento_turn >= RESGATE_LIMITS.MAX_APROFUNDAMENTO_TURNS)
      return STAGES.QUALIFICACAO;
    return STAGES.APROFUNDAMENTO;
  }

  // ══════════════════════════════════════════════════════════════
  // QUALIFICACAO → EXPLORACAO | FINALIZACAO | OBJECAO
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.QUALIFICACAO) {
    if (routeTag === "EXPLORACAO" || signals.HAS_DOUBTS_SIGNAL)          return STAGES.EXPLORACAO;
    if (routeTag === "OBJECAO" || signals.NO_INTEREST_SIGNAL)            return STAGES.OBJECAO;
    if (routeTag === "FINALIZACAO" || signals.FORWARD_ACCEPTED_SIGNAL)   return STAGES.FINALIZACAO;
    if (routeTag === "MOTIVO_DESISTENCIA")                               return STAGES.MOTIVO_DESISTENCIA;
    if (decision?.sdr_turn >= RESGATE_LIMITS.MAX_SDR_TURNS)              return STAGES.QUALIFICACAO;
    return STAGES.QUALIFICACAO;
  }

  // ══════════════════════════════════════════════════════════════
  // EXPLORACAO → QUALIFICACAO | FINALIZACAO | OBJECAO
  // Se FORWARD_ACCEPTED mas ainda há campos faltantes → QUALIFICACAO primeiro
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.EXPLORACAO) {
    if (routeTag === "QUALIFICACAO")                                     return STAGES.QUALIFICACAO;
    if (routeTag === "OBJECAO" || signals.NO_INTEREST_SIGNAL)            return STAGES.OBJECAO;
    if (routeTag === "FINALIZACAO" || signals.FORWARD_ACCEPTED_SIGNAL) {
      // Só vai para FINALIZACAO se não tem campos faltantes OU se o lead
      // já passou por qualificação (deve_qualificar_antes não está setado)
      if (decision?.deve_qualificar_antes) return STAGES.QUALIFICACAO;
      return STAGES.FINALIZACAO;
    }
    if (routeTag === "MOTIVO_DESISTENCIA")                               return STAGES.MOTIVO_DESISTENCIA;
    if (decision?.duvidas_turn >= RESGATE_LIMITS.MAX_DUVIDAS_TURNS)      return STAGES.FINALIZACAO;
    return STAGES.EXPLORACAO;
  }

  // ══════════════════════════════════════════════════════════════
  // OBJECAO → FINALIZACAO_SNOOZE | MOTIVO_DESISTENCIA | retomada
  // ══════════════════════════════════════════════════════════════
  // Se lead aceitar consultor mas tem campos faltantes → QUALIFICACAO primeiro
  if (currentStage === STAGES.OBJECAO) {
    if (routeTag === "FINALIZACAO_SNOOZE" || signals.SNOOZE_REQUEST_SIGNAL)
      return STAGES.FINALIZACAO_SNOOZE;
    if (routeTag === "MOTIVO_DESISTENCIA" || signals.NO_INTEREST_SIGNAL)
      return STAGES.MOTIVO_DESISTENCIA;
    if (routeTag === "FINALIZACAO" || signals.FORWARD_ACCEPTED_SIGNAL) {
      if (decision?.deve_qualificar_antes) return STAGES.QUALIFICACAO;
      return STAGES.FINALIZACAO;
    }
    if (routeTag === "QUALIFICACAO")   return STAGES.QUALIFICACAO;
    if (routeTag === "ABERTURA")       return STAGES.ABERTURA;
    if (routeTag === "APROFUNDAMENTO") return STAGES.APROFUNDAMENTO;
    if (routeTag === "EXPLORACAO")     return STAGES.EXPLORACAO;
    return STAGES.OBJECAO;
  }

  // ══════════════════════════════════════════════════════════════
  // MOTIVO_DESISTENCIA → ENCERRADO | ABERTURA (revival)
  // ══════════════════════════════════════════════════════════════
  if (currentStage === STAGES.MOTIVO_DESISTENCIA) {
    if (routeTag === "ENCERRADO" || signals.MOTIVO_RECEIVED) return STAGES.ENCERRADO;
    if (routeTag === "ABERTURA"  && signals.INTEREST_REVIVED) return STAGES.ABERTURA;
    return STAGES.MOTIVO_DESISTENCIA;
  }

  // ══════════════════════════════════════════════════════════════
  // Estágios terminais — nova mensagem vai para POS_FINALIZACAO
  // ══════════════════════════════════════════════════════════════
  if (
    currentStage === STAGES.FINALIZACAO ||
    currentStage === STAGES.FINALIZACAO_SNOOZE ||
    currentStage === STAGES.ENCERRADO ||
    currentStage === STAGES.DESQUALIFICACAO
  ) {
    return STAGES.POS_FINALIZACAO;
  }

  // ══════════════════════════════════════════════════════════════
  // Entrada inicial — toda conversa começa em ABERTURA
  // ══════════════════════════════════════════════════════════════
  if (routeTag === "ABERTURA") return STAGES.ABERTURA;

  return currentStage || STAGES.ABERTURA;
}