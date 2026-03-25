/**
 * adapters/rag/index.js
 *
 * Barrel export dos RAG adapters.
 */

export { searchRAG, searchMultipleRAG } from "./vectorSearch.js";
export { formatChunk }                  from "./chunkFormatter.js";