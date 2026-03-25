/**
 * services/lossReasonHandler.js
 *
 * Centraliza toda a lógica de "motivo de perda":
 *   - Menu WPP interativo (opções por motivo de resgate)
 *   - Mapeamento de opção escolhida → ID de motivo de perda no RD Station
 *   - Labels de motivos para anotações
 *
 * Origem: MENU_MOTIVOS_PERDA e getMenuOpcoes() do chat.js +
 *         getMotivoPerdaIdFallback() e getLabelFallback() do rdSync.js +
 *         MOTIVOS_PERDA, LABELS do rdSync.js
 *
 * Dependências:
 *   adapters/rdstation/fieldMapping.js → IDs de motivos de perda
 */

import { MOTIVOS_PERDA, LABELS_PERDA_DEFAULT, LABELS_PERDA_TP4 } from "../adapters/rdstation/fieldMapping.js";

// =============================================================================
// MENU WPP INTERATIVO
// =============================================================================

const MENU_MOTIVOS_PERDA = {
  default: [
    { id: "opt_1", title: "Desisti do projeto",        description: "Não vou mais seguir com isso" },
    { id: "opt_2", title: "Preço",                     description: "Encontrei opção mais barata" },
    { id: "opt_3", title: "Funcionalidade",            description: "Outro sistema atende melhor" },
    { id: "opt_4", title: "Integração",                description: "Outro sistema se integra melhor" },
    { id: "opt_5", title: "Usabilidade",               description: "Prefiro a facilidade de outro sistema" },
    { id: "opt_6", title: "Demora no atendimento",     description: "Optei por outra solução pelo atendimento" },
    { id: "opt_7", title: "Outros",                    description: "Outro motivo" },
  ],
  4: [
    { id: "opt_1", title: "Desisti do projeto",        description: "Não vou mais seguir com isso" },
    { id: "opt_2", title: "Preço",                     description: "Encontrei opção mais barata" },
    { id: "opt_3", title: "Funcionalidade",            description: "Outro sistema atende melhor" },
    { id: "opt_4", title: "Integração",                description: "Outro sistema se integra melhor" },
    { id: "opt_5", title: "Usabilidade",               description: "Prefiro a facilidade de outro sistema" },
    { id: "opt_6", title: "Demora no atendimento",     description: "Optei por outra solução pelo atendimento" },
    { id: "opt_7", title: "Outros",                    description: "Outro motivo" },
  ],
};

/**
 * Retorna as opções do menu WPP para o motivo de resgate dado.
 * @param {number} motivoResgate — número do motivo de resgate (1-6)
 * @returns {Array<{ id: string, title: string, description: string }>}
 */
export function getMenuOptions(motivoResgate) {
  return MENU_MOTIVOS_PERDA[motivoResgate] || MENU_MOTIVOS_PERDA.default;
}

// =============================================================================
// MAPEAMENTO: OPÇÃO → ID DE MOTIVO DE PERDA NO RD
// =============================================================================

/**
 * Dado o número da opção escolhida pelo lead e o motivo de resgate,
 * retorna o ID do motivo de perda no RD Station.
 *
 * @param {number|null} motivoNum     — opção escolhida (1-5)
 * @param {number}      motivoResgate — número do motivo de resgate
 * @returns {string} — ID do motivo de perda no RD
 */
export function getMotivoPerdaId(motivoNum, motivoResgate) {
  // Mapeamento direto opt_1…opt_7 → ID no RD Station
  // Mesmo mapa para todos os motivos de resgate (incluindo TP4)
  const map = {
    1: MOTIVOS_PERDA.DESISTIU_DO_PROJETO,
    2: MOTIVOS_PERDA.PRECO,
    3: MOTIVOS_PERDA.OPTOU_PELA_CONCORRENCIA_FALTA_DE_FUNCAO,
    4: MOTIVOS_PERDA.OPTOU_PELA_CONCORRENCIA_INTEGRACAO,
    5: MOTIVOS_PERDA.OPTOU_USABILIDADE,
    6: MOTIVOS_PERDA.MENU_DEMORA_ATENDIMENTO,
    7: MOTIVOS_PERDA.OUTROS,
  };
  return map[motivoNum] || MOTIVOS_PERDA.MENU_OUTROS;
}

/**
 * Retorna o label legível do motivo de perda.
 *
 * @param {number|null} motivoNum     — opção escolhida
 * @param {number}      motivoResgate — número do motivo de resgate
 * @returns {string}
 */
export function getMotivoPerdaLabel(motivoNum, motivoResgate) {
  const labels = motivoResgate === 4 ? LABELS_PERDA_TP4 : LABELS_PERDA_DEFAULT;
  return labels[motivoNum] || "Outro motivo";
}