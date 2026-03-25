/**
 * adapters/firebase/followupStore.js
 *
 * CRUD da coleção `followups`.
 *
 * INTERFACE:
 *   ref(userId)                           → DocumentReference
 *   load(userId)                          → FollowupData | null
 *   schedule(userId, leadId, delayMs)     → void
 *   cancel(userId, reason?)               → void
 *
 * Conforme Especificação BD Luna Resgate:
 *   - Timestamps com serverTimestamp() (spec seção 4)
 *   - Coleção `followups` (não é origin-aware)
 */

import { db, TS, TSFromDate } from "./connection.js";

// ── Referência ──────────────────────────────────────────────────

/**
 * @param {string} userId
 * @returns {FirebaseFirestore.DocumentReference}
 */
export function ref(userId) {
  return db.collection("followups").doc(String(userId || "").trim());
}

// ── Leitura ─────────────────────────────────────────────────────

/**
 * Carrega o documento de followup.
 * Retorna null se não existir.
 *
 * @param {string} userId
 * @returns {Promise<Object|null>}
 */
export async function load(userId) {
  const snap = await ref(userId).get();
  return snap.exists ? snap.data() : null;
}

// ── Escrita ─────────────────────────────────────────────────────

/**
 * Agenda um follow-up (se não houver um pendente).
 *
 * @param {string} userId
 * @param {string} leadId
 * @param {number} delayMs – delay em milissegundos para a execução
 */
export async function schedule(userId, leadId, delayMs) {
  if (!userId || !leadId) return;

  const existing = await load(userId);
  if (existing?.status === "scheduled") {
    console.log("[followupStore] Já existe followup agendado para:", userId);
    return;
  }

  const executeAt = new Date(Date.now() + delayMs);

  await ref(userId).set({
    userId,
    leadId,
    attemptNumber: 1,
    executeAt:     TSFromDate(executeAt),
    status:        "scheduled",
    updatedAt:     TS(),
  });
}

/**
 * Cancela um follow-up pendente.
 *
 * @param {string} userId
 * @param {string} [reason="cancelled"]
 */
export async function cancel(userId, reason = "cancelled") {
  const existing = await load(userId);
  if (!existing || existing.status !== "scheduled") return;

  await ref(userId).update({
    status:      "cancelled",
    cancelledAt: TS(),
    reason,
  });
}