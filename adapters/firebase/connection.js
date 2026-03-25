/**
 * adapters/firebase/connection.js
 *
 * Inicialização do Firebase Admin SDK.
 * Ponto único de acesso ao Firestore — nenhum outro módulo
 * deve chamar admin.initializeApp() ou admin.firestore() diretamente.
 *
 * INTERFACE:
 *   db   → instância Firestore
 *   TS() → FieldValue.serverTimestamp()
 *   TSFromDate(date) → Timestamp.fromDate(date)
 *   TSNow()          → Timestamp.now()
 */

import admin from "firebase-admin";

if (!admin.apps.length) admin.initializeApp();

export const db = admin.firestore();

// ── Timestamp helpers ──────────────────────────────────────────
export const TS          = () => admin.firestore.FieldValue.serverTimestamp();
export const TSFromDate  = (date) => admin.firestore.Timestamp.fromDate(date);
export const TSNow       = () => admin.firestore.Timestamp.now();

// ── Coleções origin-aware ──────────────────────────────────────
const TEST_ORIGINS = new Set(["simulator", "multi-teste", "react_simulator_ai_vs_ai"]);

/**
 * Retorna o nome da coleção ajustado para origens de teste.
 * Origens de teste usam sufixo `_teste`.
 *
 * @param {string} base   – nome base da coleção (ex: "chat_sessions")
 * @param {string} origin – origem da requisição
 * @returns {string}
 */
export function getCol(base, origin) {
  return TEST_ORIGINS.has(origin) ? `${base}_teste` : base;
}

/**
 * Verifica se a origem é de teste.
 * @param {string} origin
 * @returns {boolean}
 */
export function isTestOrigin(origin) {
  return TEST_ORIGINS.has(origin);
}