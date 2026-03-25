/**
 * adapters/gemini/generate.js
 *
 * Wrapper sobre a API Gemini para geração de texto e JSON.
 * Todos os módulos usam este adapter para chamar o modelo.
 *
 * INTERFACE:
 *   generate(opts)           → string | Object
 *   generateReply(opts)      → alias de generate
 *   generateWithRouting(opts) → { reply: string, routeCall: object|null }
 *
 * Opts padrão:
 *   userMessage, history?, systemPrompt?, temperature?, maxTokens?,
 *   isJson?, model?, historyLimit?, timeoutMs?, retries?
 *
 * Opts extras para generateWithRouting:
 *   routingTools  → array de FunctionDeclaration do Gemini (as tools de rota)
 */

import { ai, MODELS } from "./client.js";
import { safeParseJson } from "./jsonRepair.js";

// ── Defaults ────────────────────────────────────────────────────
const DEFAULTS = {
  temperature:   0.6,
  maxTokens:     450,
  historyLimit:  30,
  timeoutMs:     25_000,
  retries:       5,
  retryBaseMs:   2_000,
  retryMaxMs:    30_000,
};

// =============================================================================
// DETECÇÃO DE ERROS RETRIÁVEIS
// =============================================================================

function isRetryable(err) {
  const msg = String(err?.message ?? "").toLowerCase();
  if (msg.includes("429") || msg.includes("resource_exhausted") || msg.includes("resource exhausted")) return true;
  if (msg.includes("503") || msg.includes("500") || msg.includes("unavailable")) return true;
  if (msg.includes("timeout")) return true;
  if (msg.includes("fetch failed") || msg.includes("econnreset") || msg.includes("enotfound")) return true;
  return false;
}

// =============================================================================
// BACKOFF EXPONENCIAL COM JITTER
// =============================================================================

function backoffMs(attempt, baseMs = DEFAULTS.retryBaseMs, maxMs = DEFAULTS.retryMaxMs) {
  const exponential = baseMs * Math.pow(2, attempt - 1);
  const jitter      = Math.random() * 1_000;
  return Math.min(exponential + jitter, maxMs);
}

// =============================================================================
// SANITIZAÇÃO DO HISTÓRICO
// =============================================================================

const ALLOWED_ROLES = new Set(["user", "model"]);
const MODEL_ALIASES = new Set(["assistant", "model"]);

function sanitizeHistory(history = [], limit) {
  if (!Array.isArray(history) || limit <= 0) return [];
  const out = [];
  for (const m of history) {
    if (!m || typeof m !== "object") continue;
    const text = typeof m.text === "string" ? m.text.trim() : "";
    if (!text) continue;
    const role = MODEL_ALIASES.has(String(m.role || "").toLowerCase())
      ? "model"
      : String(m.role || "").toLowerCase();
    if (!ALLOWED_ROLES.has(role)) continue;
    out.push({ role, parts: [{ text }] });
  }
  return out.slice(-limit);
}

// =============================================================================
// EXTRAÇÃO DE TEXTO DA RESPOSTA
// =============================================================================

function extractText(response) {
  if (!response) return null;

  try {
    if (typeof response.text === "function") {
      const t = response.text();
      if (typeof t === "string" && t.length > 0) return t;
    }
  } catch {}

  if (typeof response.text === "string" && response.text.length > 0) return response.text;

  try {
    if (typeof response.response?.text === "function") {
      const t = response.response.text();
      if (typeof t === "string" && t.length > 0) return t;
    }
  } catch {}

  if (typeof response.response?.text === "string" && response.response.text.length > 0) {
    return response.response.text;
  }

  const candidate = response?.candidates?.[0] ?? response?.response?.candidates?.[0];
  const parts     = candidate?.content?.parts ?? candidate?.content?.[0]?.parts ?? [];
  const partText  = parts?.[0]?.text;
  if (typeof partText === "string" && partText.length > 0) return partText;

  return null;
}

// =============================================================================
// EXTRAÇÃO DE FUNCTION CALL DA RESPOSTA
// =============================================================================

/**
 * Extrai o primeiro function call encontrado na resposta do Gemini.
 * Retorna { name, args } ou null se não houver.
 */
function extractFunctionCall(response) {
  // Caminho 1: SDK chat — candidates[0].content.parts
  const candidate =
    response?.candidates?.[0] ??
    response?.response?.candidates?.[0];

  const parts = candidate?.content?.parts ?? [];

  for (const part of parts) {
    if (part?.functionCall) {
      return {
        name: part.functionCall.name,
        args: part.functionCall.args ? { ...part.functionCall.args } : {},
      };
    }
  }

  // Caminho 2: alguns SDKs expõem diretamente
  if (response?.functionCall) {
    return {
      name: response.functionCall.name,
      args: response.functionCall.args ? { ...response.functionCall.args } : {},
    };
  }

  return null;
}

// =============================================================================
// TIMEOUT
// =============================================================================

/**
 * Executa uma Promise com timeout real, abortando a operação via Signal.
 */

async function withTimeout(operationFn, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);

  try {
    // Executamos a função que recebe o sinal de cancelamento
    return await operationFn(controller.signal);
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error("timeout");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// =============================================================================
// GERAÇÃO PRINCIPAL (texto / JSON — sem function calling)
// =============================================================================

export async function generate({
  userMessage,
  history      = [],
  systemPrompt = "",
  temperature  = DEFAULTS.temperature,
  maxTokens    = DEFAULTS.maxTokens,
  isJson       = false,
  model        = MODELS.RESPONSE,
  historyLimit = DEFAULTS.historyLimit,
  timeoutMs    = DEFAULTS.timeoutMs,
  retries      = DEFAULTS.retries,
}) {
  let lastError = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const chat = ai.chats.create({
        model,
        config: {
          systemInstruction: systemPrompt,
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
            responseMimeType: isJson ? "application/json" : "text/plain",
          },
        },
        history: sanitizeHistory(history, historyLimit),
      });

      const response = await withTimeout(
        (signal) => chat.sendMessage({ message: userMessage }, { signal }),
        timeoutMs
      );

      const text = extractText(response);

      if (!text) {
        console.warn(
          `[GEN] extractText retornou null na tentativa ${attempt}.`,
          `Chaves do response: ${Object.keys(response ?? {}).join(", ")}`,
        );
      }

      if (isJson) {
        const parsed = safeParseJson(text);
        if (parsed) return parsed;
        console.warn(
          `[GEN] safeParseJson falhou na tentativa ${attempt}.`,
          `text bruto (300 chars): ${String(text ?? "NULL").slice(0, 300)}`,
        );
        throw new Error("Resposta não é JSON válido");
      }

      return text ?? "";

    } catch (err) {
      lastError = err;
      const retriable = isRetryable(err);
      const is429     = String(err?.message ?? "").includes("429") ||
                        String(err?.message ?? "").toLowerCase().includes("resource");

      if (attempt < retries && retriable) {
        const wait = backoffMs(attempt);
        console.warn(
          `[GEN] Tentativa ${attempt}/${retries} falhou` +
          `${is429 ? " (429 - rate limit)" : ""}: ${err?.message}` +
          ` — aguardando ${Math.round(wait / 1000)}s antes de tentar novamente.`,
        );
        await new Promise((r) => setTimeout(r, wait));
      } else {
        console.warn(
          `[GEN] Tentativa ${attempt}/${retries} falhou` +
          `${!retriable ? " (erro não retriável, abortando)" : ""}: ${err?.message}`,
        );
        if (!retriable) break;
      }
    }
  }

  console.error(`[GEN] Todas as tentativas falharam:`, lastError?.message);

  if (isJson) {
    return { error: true, code: "GEN_FAIL", message: lastError?.message ?? "unknown_error" };
  }

  return "Desculpe, tive um problema técnico. Pode tentar de novo?";
}

// =============================================================================
// GERAÇÃO COM FUNCTION CALLING PARA ROTEAMENTO
// =============================================================================

/**
 * Gera a resposta da Luna com tools de rota disponíveis.
 *
 * O modelo pode:
 *   - Responder em texto puro  → routeCall = null  (permanece no estágio atual)
 *   - Chamar uma routing tool  → routeCall = { name, args }  (orquestrador muda de estágio)
 *
 * @param {object} opts
 * @param {string}   opts.userMessage
 * @param {Array}    opts.history
 * @param {string}   opts.systemPrompt
 * @param {Array}    opts.routingTools   - array de FunctionDeclaration
 * @param {number}   [opts.temperature]
 * @param {number}   [opts.maxTokens]
 * @param {string}   [opts.model]
 * @param {number}   [opts.historyLimit]
 * @param {number}   [opts.timeoutMs]
 * @param {number}   [opts.retries]
 *
 * @returns {Promise<{ reply: string, routeCall: { name: string, args: object }|null }>}
 */
export async function generateWithRouting({
  userMessage,
  history      = [],
  systemPrompt = "",
  routingTools = [],
  temperature  = DEFAULTS.temperature,
  maxTokens    = DEFAULTS.maxTokens,
  model        = MODELS.RESPONSE,
  historyLimit = DEFAULTS.historyLimit,
  timeoutMs    = DEFAULTS.timeoutMs,
  retries      = DEFAULTS.retries,
}) {
  let lastError = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const chatConfig = {
        model,
        config: {
          systemInstruction: systemPrompt,
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        },
        history: sanitizeHistory(history, historyLimit),
      };

      // Injeta tools apenas se existirem
      if (routingTools.length > 0) {
        chatConfig.config.tools = [{ functionDeclarations: routingTools }];
        // AUTO = modelo decide se chama tool ou responde em texto
        chatConfig.config.toolConfig = { functionCallingConfig: { mode: "AUTO" } };
      }

      const chat     = ai.chats.create(chatConfig);
      const response = await withTimeout(
        (signal) => chat.sendMessage({ message: userMessage }, { signal }),
        timeoutMs
      );

      // ── Verifica se houve function call ──────────────────────────
      const routeCall = extractFunctionCall(response);

      if (routeCall) {
        // Modelo chamou uma tool de rota — não há texto de reply neste turno
        console.log(`[GEN_ROUTING] Function call detectada: ${routeCall.name}`, routeCall.args);
        return { reply: null, routeCall };
      }

      // ── Resposta de texto puro ────────────────────────────────────
      const text = extractText(response);

      if (!text) {
        console.warn(
          `[GEN_ROUTING] extractText retornou null na tentativa ${attempt}.`,
          `Chaves do response: ${Object.keys(response ?? {}).join(", ")}`,
        );
        throw new Error("Resposta vazia — sem texto e sem function call");
      }

      return { reply: text, routeCall: null };

    } catch (err) {
      lastError = err;
      const retriable = isRetryable(err);
      const is429     = String(err?.message ?? "").includes("429") ||
                        String(err?.message ?? "").toLowerCase().includes("resource");

      if (attempt < retries && retriable) {
        const wait = backoffMs(attempt);
        console.warn(
          `[GEN_ROUTING] Tentativa ${attempt}/${retries} falhou` +
          `${is429 ? " (429)" : ""}: ${err?.message}` +
          ` — aguardando ${Math.round(wait / 1000)}s.`,
        );
        await new Promise((r) => setTimeout(r, wait));
      } else {
        console.warn(
          `[GEN_ROUTING] Tentativa ${attempt}/${retries} falhou` +
          `${!retriable ? " (não retriável, abortando)" : ""}: ${err?.message}`,
        );
        if (!retriable) break;
      }
    }
  }

  console.error(`[GEN_ROUTING] Todas as tentativas falharam:`, lastError?.message);
  return {
    reply:     "Desculpe, tive um problema técnico. Pode tentar de novo?",
    routeCall: null,
  };
}

// Alias para compatibilidade
export const generateReply = generate;