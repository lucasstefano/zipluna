/**
 * adapters/rdstation/client.js
 *
 * HTTP client para o RD Station CRM.
 * Wrapper com timeout, retry e logging.
 *
 * INTERFACE:
 *   safeFetch(url, options?, retries?)  → Object | null
 *   rdGet(path, params?)               → Object | null
 *   rdPut(path, payload)               → Object | null
 *   rdPost(endpoint, payload)          → Object | null
 *
 * Configuração via env:
 *   RD_TOKEN_CRM – token de autenticação
 */

import axios from "axios";

// ── Config ──────────────────────────────────────────────────────

const RD_BASE_URL = "https://crm.rdstation.com/api/v1";
const RD_TOKEN    = () =>  process.env.RD_TOKEN_CRM;

const TIMEOUT_MS  = 10_000;
const MAX_RETRIES = 2;
const RETRY_DELAY = 1_000;

// ── Cloud Run endpoints (proxy functions) ───────────────────────

export const ENDPOINTS = Object.freeze({
  CRIAR:        process.env.API_CRIAR,
  ANOTACAO:     process.env.API_ANOTACAO,
  BUSCAR_ID:    process.env.API_BUSCAR_ID,
  BUSCAR_EMAIL: process.env.API_BUSCAR_EMAIL,
  ATUALIZAR:    process.env.API_ATUALIZAR,
});

// ── safeFetch (fetch-based, para os Cloud Run endpoints) ────────

/**
 * Fetch com timeout, retry e parse seguro.
 *
 * @param {string} url
 * @param {Object} [options={}]
 * @param {number} [retries=MAX_RETRIES]
 * @returns {Promise<Object|null>}
 */
export async function safeFetch(url, options = {}, retries = MAX_RETRIES) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);

    // --- Lógica de Status HTTP ---
    if (!res.ok) {
      if (res.status >= 500 && retries > 0) {
        console.warn(`[RD] HTTP ${res.status} (Server Error), retrying... (${retries} left)`);
        await new Promise((r) => setTimeout(r, RETRY_DELAY));
        return safeFetch(url, options, retries - 1);
      }
      
      let body = "";
      try { body = await res.text(); } catch {}
      console.error(`[RD] HTTP ${res.status} em ${url}`, body || "");
      return null;
    }

    // --- Parsing do Body ---
    const txt = await res.text();
    if (!txt) return { success: true };

    try {
      return JSON.parse(txt);
    } catch {
      return { success: true, raw: txt };
    }

  } catch (err) {
    clearTimeout(timer);

    const isTimeout = err.name === 'AbortError' || err.message?.includes('timeout');
    const errorType = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";

    if (retries > 0) {
      console.warn(`[RD] ${errorType} em ${url}. Tentando novamente... (${retries} left)`);
      
      // Se for timeout, talvez você queira um delay maior ou apenas logar
      await new Promise((r) => setTimeout(r, RETRY_DELAY));
      return safeFetch(url, options, retries - 1);
    }

    // Se as tentativas acabarem, logamos o erro específico
    console.error(`[RD] Falha definitiva em ${url} após retries. Motivo: ${errorType} - ${err.message}`);
    return null;
  }
}
// ── Axios helpers (para a API direta do RD) ─────────────────────

/**
 * GET na API direta do RD Station.
 *
 * @param {string} path   – ex: `/deals/${dealId}`
 * @param {Object} [params={}]
 * @returns {Promise<Object|null>}
 */
export async function rdGet(path, params = {}) {
  try {
    const { data } = await axios.get(`${RD_BASE_URL}${path}`, {
      params:  { token: RD_TOKEN(), ...params },
      timeout: TIMEOUT_MS,
    });
    return data;
  } catch (err) {
    console.error(`[RD] GET ${path} falhou:`, err?.response?.status, err?.message);
    return null;
  }
}

/**
 * PUT na API direta do RD Station.
 *
 * @param {string} path     – ex: `/deals/${dealId}`
 * @param {Object} payload
 * @returns {Promise<Object|null>}
 */
export async function rdPut(path, payload) {
  try {
    const url = `${RD_BASE_URL}${path}?token=${RD_TOKEN()}`;
    const { data } = await axios.put(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: TIMEOUT_MS,
    });
    return data;
  } catch (err) {
    console.error(`[RD] PUT ${path} falhou:`, err?.response?.status, err?.message);
    throw err;
  }
}

/**
 * POST num endpoint Cloud Run (proxy).
 *
 * @param {string} endpoint – URL completa do Cloud Run
 * @param {Object} payload
 * @returns {Promise<Object|null>}
 */
export async function rdPost(endpoint, payload) {
  return safeFetch(endpoint, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify(payload || {}),
  });
}