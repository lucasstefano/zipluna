/**
 * adapters/gemini/jsonRepair.js
 *
 * Utilitários para reparação de JSON malformado retornado pelo modelo.
 * Funções PURAS — sem I/O.
 *
 * INTERFACE:
 *   repairJson(raw)     → string | null
 *   safeParseJson(text) → Object | null
 */

/**
 * Tenta reparar uma string JSON malformada.
 * Remove markdown fences, smart quotes, trailing commas, comentários.
 *
 * @param {string} raw
 * @returns {string|null}
 */
export function repairJson(raw) {
  if (!raw) return null;
  let s = String(raw).trim();

  // Remove markdown code fences
  s = s.replace(/```json\s*/gi, "").replace(/```\s*/g, "");

  // Encontra o início do JSON
  const start = Math.min(
    s.indexOf("{") >= 0 ? s.indexOf("{") : Infinity,
    s.indexOf("[") >= 0 ? s.indexOf("[") : Infinity,
  );
  if (start !== Infinity && start > 0) s = s.slice(start);

  // Encontra o fim do JSON
  const end = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
  if (end > 0 && end < s.length - 1) s = s.slice(0, end + 1);

  // Corrige smart quotes
  s = s.replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"');
  s = s.replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'");

  // Remove trailing commas
  s = s.replace(/,\s*([\]}])/g, "$1");

  // Remove comentários
  s = s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

  // Remove control characters
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");

  return s.trim();
}

/**
 * Parse JSON seguro com fallback para repairJson.
 *
 * @param {string} text
 * @returns {Object|null}
 */
export function safeParseJson(text) {
  if (!text) return null;
  const raw = String(text).trim();

  // Tentativa direta
  try { return JSON.parse(raw); } catch {}

  // Tentativa com reparação
  const repaired = repairJson(raw);
  if (repaired) {
    try { return JSON.parse(repaired); } catch {}

    // Último recurso: extrair primeiro objeto/array
    const match = repaired.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (match) {
      try { return JSON.parse(match[1]); } catch {}
    }
  }

  return null;
}