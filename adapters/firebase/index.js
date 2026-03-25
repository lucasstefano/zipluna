/**
 * adapters/firebase/index.js
 *
 * Barrel export de todos os Firebase adapters.
 */

export * as connection    from "./connection.js";
export * as sessionStore  from "./sessionStore.js";
export * as messageStore  from "./messageStore.js";
export * as leadStore     from "./leadStore.js";
export * as indexStore    from "./indexStore.js";
export * as followupStore from "./followupStore.js";

// Re-exports diretos mais usados
export { db, getCol, isTestOrigin, TS, TSNow, TSFromDate } from "./connection.js";