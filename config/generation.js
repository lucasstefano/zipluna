export const GENERATION = Object.freeze({
// ── Parâmetros de geração ─────────────────────────────────
  TOKENS: {
    TEMPERATURE_HIGH:          0.7,
    TEMPERATURE_DEFAULT:       0.6,
    TEMPERATURE_RAG:           0.1,
    TEMPERATURE_LOW:           0.3,
    TEMPERATURE_DETERMINISTIC: 0.1,
    MAX_TOKENS_DECISION:       2000,
    MAX_TOKENS_REPLY:          450,
    MAX_TOKENS_SUMMARY:        150,
  },
// ── Limites operacionais ───────────────────────────────────
  LIMITS: {
    HISTORY:     30,
    RAG_RESULTS:  3,
  },
// ── Timeouts / retry ──────────────────────────────────────
  TIMEOUTS: {
    API_CALL:       25000, // 25s — margem para o endpoint global rotear
    RETRY_BASE_MS:   5000, // base do backoff exponencial (2s → 4s → 8s → 16s → 32s)
    RETRY_MAX_MS:   30000, // teto do backoff
    RETRIES:            5,
  }
})