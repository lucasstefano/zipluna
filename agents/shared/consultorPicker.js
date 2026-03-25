/**
 * agents/shared/consultorPicker.js
 *
 * Escolhe um consultor de forma determinística por hash do lead.
 * Mesmo lead → mesmo consultor, sempre.
 */

const DEFAULT_POOL = ["Nathalya", "Johnny", "Jéssica"];

function hashStr(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * @param {object} leadData — dados do lead (usa lead_id, resgate_deal_id, telefone, email ou nome como seed)
 * @param {string[]} [pool] — lista de consultores (default: pool padrão)
 * @returns {string} — nome do consultor selecionado
 */
export function pick(leadData, pool = DEFAULT_POOL) {
  const c    = leadData?.dados_contato || {};
  const seed = leadData?.lead_id
    || leadData?.resgate_deal_id
    || c.telefone
    || c.email
    || c.nome
    || "fallback";
  return pool[hashStr(String(seed)) % pool.length];
}