/**
 * adapters/rdstation/index.js
 *
 * Barrel export de todos os RD Station adapters.
 */

export * as client       from "./client.js";
export * as dealFetcher  from "./dealFetcher.js";
export * as dealSync     from "./dealSync.js";
export * as fieldMapping from "./fieldMapping.js";

// Re-exports diretos mais usados
export { fetchDeal, fetchDealByEmail, extractDealFields, fetchDealWithHistory } from "./dealFetcher.js";
export { adicionarAnotacao, marcarDealPerdido, atualizarNegociacao, criarDeal, addAnnotationInParts, listarTarefas, concluirTarefa, criarTarefa } from "./dealSync.js";
export { buildDealCustomFields, RD_CUSTOM_FIELD_IDS, MOTIVOS_PERDA, ETAPA_IDS } from "./fieldMapping.js";