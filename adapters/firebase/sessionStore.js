/**
 * adapters/firebase/sessionStore.js
 *
 * CRUD da coleção `chat_sessions` (origin-aware).
 *
 * INTERFACE:
 *   ref(userId, origin)                     → DocumentReference
 *   load(userId, origin)                    → SessionData | {}
 *   update(userId, leadId, fields, origin)  → void
 *   touch(userId, origin)                   → void
 *
 * Conforme Especificação BD Luna Resgate:
 *   - Campos estruturados: agent_mode, current_stage, turn_count,
 *     dados_rd, dados_conversa, dados_contato, resgate_*
 *   - Timestamps com serverTimestamp()
 *   - Coleções com sufixo _teste para origens de teste
 */

import { db, getCol, TS } from "./connection.js";

// ── Referência ──────────────────────────────────────────────────
const FIRESTORE_CHAT_SESSIONS    = process.env.FIRESTORE_CHAT_SESSIONS;

/**
 * Retorna a DocumentReference da sessão.
 * @param {string} userId
 * @param {string} origin
 * @returns {FirebaseFirestore.DocumentReference}
 */
export function ref(userId, origin) {
  return db
    .collection(getCol(FIRESTORE_CHAT_SESSIONS, origin))
    .doc(String(userId || "").trim());
}

// ── Leitura ─────────────────────────────────────────────────────

/**
 * Carrega os dados da sessão.
 * Retorna {} se a sessão não existir.
 *
 * @param {string} userId
 * @param {string} origin
 * @returns {Promise<Object>}
 */
export async function load(userId, origin) {
  const snap = await ref(userId, origin).get();
  return snap.exists ? snap.data() || {} : {};
}

// ── Escrita ─────────────────────────────────────────────────────

/**
 * Atualiza a sessão com merge.
 * Adiciona updatedAt e lead_id automaticamente.
 *
 * @param {string}      userId
 * @param {string|null} leadId
 * @param {Object}      sessionFields – campos a salvar
 * @param {string}      origin
 */
export async function update(userId, leadId, sessionFields, origin) {
  if (!userId) return;

  const payload = {
    ...sessionFields,
    updatedAt: TS(),
  };

  if (leadId) payload.lead_id = leadId;

  await ref(userId, origin).set(payload, { merge: true });
}

/**
 * Atualiza o timestamp de última mensagem do usuário.
 *
 * @param {string} userId
 * @param {string} origin
 */
export async function touch(userId, origin) {
  await ref(userId, origin).set({ lastUserMessageAt: TS() }, { merge: true });
}