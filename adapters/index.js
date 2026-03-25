/**
 * adapters/index.js
 *
 * Barrel export de todos os adapters.
 *
 * Uso:
 *   import { sessionStore, leadStore } from "../adapters/firebase/index.js";
 *   import { dealSync, dealFetcher }   from "../adapters/rdstation/index.js";
 *   import { generate }                from "../adapters/gemini/index.js";
 *   import { searchRAG }               from "../adapters/rag/index.js";
 */

export * as firebase  from "./firebase/index.js";
export * as rdstation from "./rdstation/index.js";
export * as gemini    from "./gemini/index.js";
export * as rag       from "./rag/index.js";