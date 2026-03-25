/**
 * core/stateReducer.js
 *
 * Calcula flags de estado a partir da transição de estágio.
 * Usado pelo orchestrator APÓS o stageCalculator decidir o próximo estágio.
 *
 * Função pura — sem I/O, sem side effects.
 *
 * Origem: flags de estado calculadas inline no stateEngine.js
 *   (isDesistencia, isSuccess, isNoReturn, duvidasTurns)
 */

/**
 * Dado o estágio anterior, o próximo e os dados da sessão,
 * calcula todas as flags de estado para o turno.
 *
 * @param {Object} opts
 * @param {string} opts.prevStage         — estágio antes do turno
 * @param {string} opts.nextStage         — estágio calculado pelo stageCalculator
 * @param {number} opts.prevDuvidasTurns  — turnos de dúvida acumulados
 * @param {string} opts.duvidasStageName  — nome do estágio de dúvidas (para incrementar)
 * @param {string} opts.preEncerradoName  — nome do estágio PRE_ENCERRADO
 * @param {string} opts.encerradoName     — nome do estágio ENCERRADO
 * @param {string} opts.finalizacaoName   — nome do estágio FINALIZACAO_POSITIVO
 * @returns {Object}
 */
export function reduce({
  prevStage,
  nextStage,
  prevDuvidasTurns  = 0,
  duvidasStageName  = "RESGATE_VERIFICACAO_DUVIDAS",
  preEncerradoName  = "PRE_ENCERRADO",
  encerradoName     = "ENCERRADO",
  finalizacaoName   = "RESGATE_FINALIZACAO_POSITIVO",
}) {
  // Desistência: transição de PRE_ENCERRADO → ENCERRADO
  const isDesistencia = nextStage === encerradoName && prevStage === preEncerradoName;

  // Sucesso: entrou em FINALIZACAO_POSITIVO
  const isSuccess = nextStage === finalizacaoName;

  // No return: entrou em PRE_ENCERRADO pela primeira vez
  const isNoReturn = nextStage === preEncerradoName && prevStage !== preEncerradoName;

  // Turnos de dúvidas: incrementa só se está no estágio de dúvidas
  const duvidasTurns = nextStage === duvidasStageName
    ? prevDuvidasTurns + 1
    : prevDuvidasTurns;

  return {
    isDesistencia,
    isSuccess,
    isNoReturn,
    isPausado: false,
    duvidasTurns,
  };
}