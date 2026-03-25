/**
 * adapters/firebase/messageStore.js
 *
 * CRUD da sub-coleção `messages` dentro de `chat_sessions`.
 *
 * INTERFACE:
 *   loadHistory(userId, origin, limit?)  → Message[]
 *   saveUserMessage(userId, origin, { text, origin: msgOrigin })  → void
 *   saveModelMessage(userId, origin, { text, debugInfo? })        → void
 *
 * Cada mensagem:
 *   { role, text, createdAt, origin, ai_debug_info? }
 */

import { TS } from "./connection.js";
import { ref as sessionRef } from "./sessionStore.js";

// ── Referência da sub-coleção ───────────────────────────────────

function messagesCol(userId, origin) {
  return sessionRef(userId, origin).collection("messages");
}

// ── Leitura ─────────────────────────────────────────────────────

/**
 * Carrega o histórico de mensagens (mais recentes primeiro, depois inverte).
 *
 * @param {string} userId
 * @param {string} origin
 * @param {number} [limit=30]
 * @returns {Promise<Array<{role: string, text: string, createdAt: any, origin: string}>>}
 */
export async function loadHistory(userId, origin, limit = 30) {
  const snap = await messagesCol(userId, origin)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return snap.docs.map((d) => d.data()).reverse();
}

// ── Escrita ─────────────────────────────────────────────────────

/**
 * Salva a mensagem do usuário.
 *
 * @param {string} userId
 * @param {string} origin
 * @param {Object} opts
 * @param {string} opts.text      – conteúdo da mensagem
 * @param {string} [opts.msgOrigin] – origin da mensagem (default: origin do param)
 */
export async function saveUserMessage(userId, origin, { text, msgOrigin, messageId = null }) {
  const docData = {
    role:      "user",
    text,
    createdAt: TS(),
    origin:    msgOrigin || origin,
  };

  if (messageId) {
    docData.whatsapp_message_id = messageId;
  }

  await messagesCol(userId, origin).doc().set(docData);
}

/**
 * Salva a resposta do modelo.
 *
 * @param {string} userId
 * @param {string} origin
 * @param {Object} opts
 * @param {string} opts.text       – conteúdo da resposta
 * @param {Object} [opts.debugInfo] – dados de debug (prompt_used, decision, etc.)
 */
export async function saveModelMessage(userId, origin, { text, debugInfo }) {
  const doc = {
    role:      "model",
    text:      text || "",
    createdAt: TS(),
    origin:    "model",
  };

  if (debugInfo) doc.ai_debug_info = debugInfo;

  await messagesCol(userId, origin).doc().set(doc);
}