/**
 * adapters/gemini/index.js
 *
 * Barrel export de todos os Gemini adapters.
 */

export * as client     from "./client.js";
export * as generate   from "./generate.js";
export * as embeddings from "./embeddings.js";
export * as jsonRepair from "./jsonRepair.js";

// Re-exports diretos mais usados
export { ai, MODELS }                    from "./client.js";
export { generate as generateFn, generateReply } from "./generate.js";
export { embed, embedBatch }             from "./embeddings.js";
export { repairJson, safeParseJson }     from "./jsonRepair.js";