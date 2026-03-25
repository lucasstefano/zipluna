/**
 * adapters/firebase/leadStore.js
 *
 * CRUD da coleção `leads` (origin-aware).
 *
 * INTERFACE:
 *   ref(leadId, origin)                → DocumentReference
 *   load(leadId, origin)               → LeadData | {}
 *   update(leadId, data, origin)       → void
 *   markResgateResponse(leadId, origin) → void
 *
 * Conforme Especificação BD Luna Resgate:
 *   - resgate como sub-objeto (spec seção 1.2)
 *   - Timestamps com serverTimestamp()
 */

import { db, getCol, TS } from "./connection.js";

// ── Referência ──────────────────────────────────────────────────

/**
 * @param {string} leadId
 * @param {string} origin
 * @returns {FirebaseFirestore.DocumentReference}
 */
export function ref(leadId, origin) {
  return db
    .collection(getCol("leads", origin))
    .doc(String(leadId || "").trim());
}

// ── Leitura ─────────────────────────────────────────────────────

/**
 * Carrega os dados do lead.
 * Retorna {} se não existir ou se leadId for falsy.
 *
 * @param {string} leadId
 * @param {string} origin
 * @returns {Promise<Object>}
 */
export async function load(leadId, origin) {
  if (!leadId) return {};
  const snap = await ref(leadId, origin).get();
  return snap.exists ? snap.data() || {} : {};
}

// ── Escrita ─────────────────────────────────────────────────────

/**
 * Atualiza o lead com merge.
 * Adiciona updatedAt automaticamente.
 *
 * @param {string} leadId
 * @param {Object} data
 * @param {string} origin
 */
export async function update(leadId, data, origin) {
  if (!leadId) return;
  await ref(leadId, origin).set(
    { ...data, updatedAt: TS() },
    { merge: true },
  );
}

/**
 * Marca a primeira resposta do lead no fluxo de resgate.
 * Conforme spec seção 1.2: resgate como sub-objeto.
 *
 * @param {string} leadId
 * @param {string} origin
 */
export async function markResgateResponse(leadId, origin) {
  if (!leadId) return;
  await ref(leadId, origin).set(
    {
      resgate: {
        ativo:        false,
        respondeu_em: TS(),
        status:       "RESPONDEU",
      },
    },
    { merge: true },
  );
}