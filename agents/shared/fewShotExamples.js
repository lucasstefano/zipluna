/**
 * agents/shared/fewShotExamples.js — V1.0
 *
 * Módulo de Few-Shot Examples por intent/contexto.
 *
 * COMO FUNCIONA:
 * - Exemplos são salvos no Firestore via SalesVision (like = type "like")
 * - fetchApprovedExamples() carrega e faz cache em memória (TTL: 5 min)
 * - pickExamples() filtra por stage + signals com coeficiente de relevância
 * - selectTopN() retorna no máximo MAX_EXAMPLES mais relevantes
 * - O Assembler chama buildFewShotBlock() e injeta no prompt
 *
 * FEATURE FLAG:
 * - Setar ENABLE_FEW_SHOT = true/false para ligar/desligar
 */

import { db } from "../../adapters/firebase/connection.js";

// ─────────────────────────────────────────────────────────────────────────────
// FEATURE FLAG — mude aqui para ligar/desligar o módulo inteiro
// ─────────────────────────────────────────────────────────────────────────────
export const ENABLE_FEW_SHOT = false;

// Máximo de exemplos injetados por prompt
const MAX_EXAMPLES = 4;

// TTL do cache em memória (ms) — 5 minutos
const CACHE_TTL_MS = 5 * 60 * 1000;

// Coleção do Firestore onde os feedbacks de like são salvos (mesma do SalesVision)
const FEEDBACK_COLLECTION = "message_feedbacks";

// ─────────────────────────────────────────────────────────────────────────────
// CACHE EM MEMÓRIA
// ─────────────────────────────────────────────────────────────────────────────
let _cache = null;
let _cacheAt = 0;

/**
 * Busca todos os feedbacks com type="like" no Firestore.
 * Usa cache com TTL para não hammerar o banco a cada turno.
 * @returns {Promise<Array>}
 */
async function fetchApprovedExamples(currentStage) {
  try {
    const snap = await db
      .collection("message_feedbacks")
      .where("type", "==", "like")
      .where("aiDebugInfo.current_stage", "==", currentStage) // filtra na query
      .orderBy("createdAt", "desc")
      .limit(20) // bem menos, já chegam pré-filtrados
      .get();

    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn("[FEW_SHOT] Erro ao buscar exemplos:", err?.message);
    return [];
  }
}

/**
 * Invalida o cache imediatamente.
 * Útil chamar depois de salvar um novo like no SalesVision.
 */
export function invalidateFewShotCache() {
  _cache = null;
  _cacheAt = 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// SCORING — coeficiente de relevância
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Retorna um score de relevância (0–100) entre um exemplo salvo e o contexto atual.
 *
 * Critérios (acumulativos):
 *  +40  stage igual
 *  +25  ao menos 1 signal ativo em comum
 *  +20  keyword do userMessage do exemplo aparece na mensagem atual
 *  +15  stage_cluster igual (ex: ambos são QUALIFICACAO ou OBJECAO)
 *   -5  exemplo muito longo (> 400 chars na resposta — dificulta leitura no prompt)
 */
function scoreExample(example, { currentStage, activeSignals, currentUserMessage }) {
  let score = 0;

  const exStage   = example.aiDebugInfo?.current_stage || example.meta?.current_stage || null;
  const exSignals = example.aiDebugInfo?.decision_data?.signals || {};

  // +40: mesmo estágio
  if (exStage && exStage === currentStage) score += 40;

  // +15: stage cluster (mesma "família" de estágio)
  else if (exStage && sameCluster(exStage, currentStage)) score += 15;

  // +25: ao menos 1 signal em comum
  for (const sig of activeSignals) {
    if (exSignals[sig] === true) {
      score += 25;
      break; // conta uma vez por exemplo
    }
  }

  // +20: keyword da pergunta do usuário daquele exemplo aparece na mensagem atual
  if (example.userQuestion && currentUserMessage) {
    const exWords = tokenize(example.userQuestion);
    const curMsg  = currentUserMessage.toLowerCase();
    const hit = exWords.some((w) => w.length > 3 && curMsg.includes(w));
    if (hit) score += 20;
  }

  // -5: resposta muito longa
  if (example.aiResponse && example.aiResponse.length > 400) score -= 5;

  return score;
}

/** Agrupa estágios em clusters de comportamento similar */
function sameCluster(a, b) {
  const CLUSTERS = [
    new Set(["ABERTURA", "APROFUNDAMENTO"]),
    new Set(["QUALIFICACAO", "EXPLORACAO"]),
    new Set(["OBJECAO", "MOTIVO_DESISTENCIA"]),
    new Set(["FINALIZACAO", "FINALIZACAO_SNOOZE"]),
    new Set(["POS_FINALIZACAO", "POS_RETORNO_FRIO", "POS_SNOOZE_ATIVO", "POS_REQUALIFICACAO", "POS_REENTRADA", "POS_ECO"]),
  ];
  return CLUSTERS.some((c) => c.has(a) && c.has(b));
}

/** Tokeniza string em palavras minúsculas sem pontuação */
function tokenize(str) {
  return str
    .toLowerCase()
    .replace(/[^a-záéíóúãõâêîôûàèìòùç\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// ─────────────────────────────────────────────────────────────────────────────
// PICK — seleciona os melhores exemplos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Dado o contexto atual, retorna os N exemplos mais relevantes (score > 0).
 *
 * @param {object} ctx
 * @param {string}   ctx.currentStage        — estágio atual do agente
 * @param {object}   ctx.signals             — objeto de signals da decision (ex: { PRICE_SIGNAL: true })
 * @param {string}   ctx.currentUserMessage  — mensagem atual do lead
 * @param {number}   [ctx.maxExamples]       — sobrescreve MAX_EXAMPLES se fornecido
 * @returns {Promise<Array<{userQuestion: string, aiResponse: string}>>}
 */
export async function pickExamples({ currentStage, signals = {}, currentUserMessage, maxExamples }) {
  if (!ENABLE_FEW_SHOT) return [];

  const examples    = await fetchApprovedExamples();
  const activeSignals = Object.keys(signals).filter((k) => signals[k] === true);
  const limit       = maxExamples ?? MAX_EXAMPLES;

  const scored = examples
    .filter((ex) => ex.userQuestion && ex.aiResponse) // sanidade
    .map((ex) => ({
      ex,
      score: scoreExample(ex, { currentStage, activeSignals, currentUserMessage }),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ ex }) => ({
    userQuestion: ex.userQuestion,
    aiResponse:   ex.aiResponse,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// BUILD BLOCK — formata o bloco para o prompt
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Monta o bloco de few-shot para injetar no system prompt.
 * Retorna null se não houver exemplos ou se ENABLE_FEW_SHOT = false.
 *
 * @param {Array<{userQuestion: string, aiResponse: string}>} examples
 * @returns {string|null}
 */
export function buildFewShotBlock(examples) {
  if (!ENABLE_FEW_SHOT) return null;
  if (!examples || examples.length === 0) return null;

  const lines = [
    `[EXEMPLOS_DE_SUCESSO] — Respostas aprovadas por humanos em situações similares.`,
    `Use como referência de tom, estrutura e abordagem. NÃO copie literalmente.`,
    ``,
  ];

  examples.forEach(({ userQuestion, aiResponse }, i) => {
    lines.push(`--- Exemplo ${i + 1} ---`);
    lines.push(`Lead: ${userQuestion.trim()}`);
    lines.push(`Luna: ${aiResponse.trim()}`);
    lines.push(``);
  });

  return lines.join("\n").trimEnd();
}