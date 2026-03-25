/**
 * services/decisionService.js  — V3.5
 *
 * MUDANÇAS V3.5:
 *   - history limitado a DECISION_HISTORY_LIMIT (10 msgs) antes de passar ao modelo.
 *     O loadHistory continua retornando 30 para o generate da Luna — só o decision
 *     usa menos, pois é um classificador que não precisa de contexto longo.
 *
 * MUDANÇAS V3.4:
 *   - parseDecision robusto: extrai JSON mesmo com markdown, texto extra ou trailing commas.
 *
 * MUDANÇAS V3.3:
 *   - Usa buildDecisionPrompt(currentStage) → ~60% menos tokens de input.
 */

import { generate } from "../adapters/gemini/generate.js";
import { normalizeExtracted } from "../core/fieldnormalizer.js";
import { GENERATION } from "../config/generation.js";
import { MODELS } from "../config/models.js";
import { buildDecisionPrompt } from "../agents/resgate/decisionPrompt.js";

// Quantas mensagens do histórico o classificador realmente precisa ver.
// A Luna (generate) continua recebendo o histórico completo do orchestrator.
const DECISION_HISTORY_LIMIT = 10;

// =============================================================================
// BLOCO DE CONTEXTO
// =============================================================================

function buildContextBlock(dadosRD = {}, dadosConversa = {}, meta = {}) {
  const lines = [];

  lines.push(`\nESTAGIO_ATUAL: ${meta?.current_stage || "ABERTURA"}`);

  if (meta?.motivo_resgate) {
    lines.push(`MOTIVO_RESGATE: ${meta.motivo_resgate}`);
  }

  if (meta?.aguardando_motivo_perda) {
    lines.push(`AGUARDANDO_MOTIVO_PERDA: true`);
  }

  if (meta?.desfecho_anterior) {
    const d = meta.desfecho_anterior;
    lines.push(`\nDESFECHO_ANTERIOR: ${d.tipo || "desconhecido"}`);
    if (d.motivo_label) lines.push(`MOTIVO: ${d.motivo_label}`);
  }
  
  // const rdFilled = Object.fromEntries(
     //Object.entries(dadosRD).filter(([, v]) => v != null && v !== "" && v !== "N/A")
  // );
  //if (Object.keys(rdFilled).length > 0) {
  //   lines.push(`\n[DADOS_RD] — Dados anteriores (CONFIRMAR, não repetir):`);
  //  lines.push(JSON.stringify(rdFilled, null, 2));
  // }

  const convFilled = Object.fromEntries(
    Object.entries(dadosConversa).filter(([, v]) => v != null && v !== "" && v !== "N/A")
  );
  if (Object.keys(convFilled).length > 0) {
    lines.push(`\n[DADOS_CONVERSA] — Dados coletados nesta conversa:`);
    lines.push(JSON.stringify(convFilled, null, 2));
  }  
  
  const agora = new Date();
  const dataFormatada = agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const horaFormatada = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  lines.push(`[DATA_HORA_ATUAL]\nHoje é dia ${dataFormatada} e agora são ${horaFormatada}.`);

  return lines.join("\n");
}

// =============================================================================
// PARSE SEGURO
// =============================================================================

function parseDecision(raw) {
  if (!raw) throw new Error("[decision] Resposta vazia do modelo");
  if (typeof raw === "object") return raw;
  if (typeof raw !== "string") throw new Error("[decision] Tipo de resposta inesperado");

  const text = raw.trim();

  // 1. JSON puro direto
  try { return JSON.parse(text); } catch { /* continua */ }

  // 2. Remove bloco markdown ```json ... ``` ou ``` ... ```
  const mdMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (mdMatch) {
    try { return JSON.parse(mdMatch[1].trim()); } catch { /* continua */ }
  }

  // 3. Extrai o primeiro { } balanceado
  const extracted = extractFirstJsonObject(text);
  if (extracted !== null) {
    try { return JSON.parse(extracted); } catch { /* continua */ }
    // 4. Sanitiza trailing commas e tenta de novo
    const sanitized = removeTrailingCommas(extracted);
    try { return JSON.parse(sanitized); } catch { /* continua */ }
  }

  throw new Error("[decision] JSON inválido após todas as tentativas: " + text.slice(0, 300));
}

function extractFirstJsonObject(text) {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape)                  { escape = false; continue; }
    if (ch === "\\" && inString) { escape = true;  continue; }
    if (ch === '"')              { inString = !inString; continue; }
    if (inString)                  continue;
    if (ch === "{")                depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}

function removeTrailingCommas(text) {
  return text.replace(/,\s*([}\]])/g, "$1");
}

// =============================================================================
// CLASSIFY
// =============================================================================

export async function classify({
  userMessage,
  history,
  dadosRD        = {},
  dadosConversa  = {},
  meta           = {},
}) {
  const currentStage = meta?.current_stage || "ABERTURA";
  const decisionHistory = Array.isArray(history) ? history.slice(-DECISION_HISTORY_LIMIT) : [];

  const basePrompt   = buildDecisionPrompt(currentStage);
  const contextBlock = buildContextBlock(dadosRD, dadosConversa, meta);
  const message = userMessage  + "\n\n" + contextBlock;
  const systemPrompt = basePrompt

  const raw = await generate({
    userMessage: message,
    history:     decisionHistory,
    systemPrompt,
    temperature: GENERATION.TOKENS.TEMPERATURE_LOW,
    maxTokens:   GENERATION.TOKENS.MAX_TOKENS_DECISION,
    isJson:      true,
    model:       MODELS.DECISION,
  });

  const decision = parseDecision(raw);

  if (decision?.dados_extraidos) {
    decision.dados_extraidos = normalizeExtracted(decision.dados_extraidos);
  }

  return decision;
}