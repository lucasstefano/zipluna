/**
 * adapters/firebase/indexStore.js  — v2 (canonicalPhone)
 *
 * MUDANÇA v2:
 *   - Usa canonicalPhone() de phoneNormalizer.js em vez de normalizePhone() de validators.js
 *   - canonicalPhone() sempre gera 13 dígitos (55 + DDD + 9 + 8), inserindo o 9 se faltar
 *   - Isso resolve o link entre números do RD Station (às vezes sem 9) e WhatsApp
 *
 * INTERFACE:
 *   findLeadIdByPhone(phone, origin)                      → string | null
 *   getResgateIndex(phone, origin)                        → IndexData | null
 *   saveResgateIndex(phone, { dealId, nome, tp }, origin) → void
 *   markResgateIndexHandled(phone, origin)                → void
 */

import { canonicalPhone } from "../../core/phonenormalizer.js";
import { db, getCol, TS } from "./connection.js";

const FIRESTORE_RESGATE_INDEX_PHONE = process.env.FIRESTORE_RESGATE_INDEX_PHONE;
const FIRESTORE_LEAD_INDEX_PHONE    = process.env.FIRESTORE_LEAD_INDEX_PHONE;

function resgateIndexCol(origin) {
  return getCol(FIRESTORE_RESGATE_INDEX_PHONE, origin);
}

function leadIndexCol(origin) {
  return getCol(FIRESTORE_LEAD_INDEX_PHONE, origin);
}

// ── lead_index_phone ────────────────────────────────────────────

/**
 * Busca o leadId pelo telefone no índice lead_index_phone.
 *
 * @param {string} rawPhone – telefone bruto (qualquer formato)
 * @param {string} origin
 * @returns {Promise<string|null>}
 */
export async function findLeadIdByPhone(rawPhone, origin) {
  const phone = canonicalPhone(rawPhone); // ← sempre 13 dígitos
  if (!phone) return null;

  const snap = await db.collection(leadIndexCol(origin)).doc(phone).get();
  return snap.exists ? snap.data()?.leadId || null : null;
}

// ── resgate_index_phone ─────────────────────────────────────────

/**
 * Lê o índice de resgate.
 * Retorna null se não existir ou se já desativado (active: false).
 *
 * @param {string} rawPhone – telefone (qualquer formato)
 * @param {string} origin
 * @returns {Promise<Object|null>}
 */
export async function getResgateIndex(rawPhone, origin) {
  const phone = canonicalPhone(rawPhone); // ← normaliza antes de buscar
  if (!phone) return null;

  try {
    const snap = await db.collection(resgateIndexCol(origin)).doc(phone).get();
    if (!snap.exists) return null;
    const data = snap.data();
    if (data?.active === false) return null;
    return data;
  } catch (err) {
    console.warn("[indexStore] getResgateIndex falhou:", err?.message);
    return null;
  }
}

/**
 * Grava o índice de resgate.
 * Usa canonicalPhone para garantir chave consistente de 13 dígitos.
 *
 * @param {string} rawPhone
 * @param {Object} opts
 * @param {string} opts.dealId
 * @param {string} [opts.nome]
 * @param {number} [opts.tp]
 * @param {string} [origin="whatsapp"]
 */
export async function saveResgateIndex(rawPhone, { dealId, nome, tp }, origin = "whatsapp") {
  const phone = canonicalPhone(rawPhone); // ← normaliza antes de salvar
  if (!phone || !dealId) return;

  try {
    await db.collection(resgateIndexCol(origin)).doc(phone).set(
      {
        dealId,
        nome:      nome || "",
        tp:        tp || 1,
        active:    true,
        updatedAt: TS(),
      },
      { merge: true },
    );
    console.log(`[indexStore] Índice salvo: phone=${phone} dealId=${dealId} tp=${tp}`);
  } catch (err) {
    console.warn("[indexStore] saveResgateIndex falhou:", err?.message);
  }
}

/**
 * Marca o índice como inativo (já processado pelo agente).
 *
 * @param {string} rawPhone
 * @param {string} origin
 */
export async function markResgateIndexHandled(rawPhone, origin) {
  const phone = canonicalPhone(rawPhone); // ← normaliza
  if (!phone) return;

  try {
    await db.collection(resgateIndexCol(origin)).doc(phone).set(
      {
        active:         false,
        handledAt:      TS(),
        handledByAgent: true,
      },
      { merge: true },
    );
  } catch (err) {
    console.warn("[indexStore] markResgateIndexHandled falhou:", err?.message);
  }
}