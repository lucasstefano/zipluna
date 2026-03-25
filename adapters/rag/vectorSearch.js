/**
 * adapters/rag/vectorSearch.js
 *
 * Busca vetorial (RAG) na coleção knowledge_chunks do Firestore.
 *
 * ARQUITETURA:
 *   1. Busca vetorial    — embedding + findNearest, filtrada por intent
 *   2. Keyword match     — score léxico sobre os chunks retornados
 *   3. Score híbrido     — 0.7 * vector_similarity + 0.3 * keyword_match
 *   4. Re-rank + dedupe  — ordena e retorna top-N únicos
 *
 * INTERFACE:
 *   searchRAG(query, limit?, intent?)   → string[]
 *   searchMultipleRAG(queries, limit?)  → string
 */

import { db }          from "../firebase/connection.js";
import { embed }       from "../gemini/embeddings.js";
import { formatChunk } from "./chunkFormatter.js";
import { FieldValue }  from "firebase-admin/firestore";

// ── Constantes ───────────────────────────────────────────────────────────────

const DEFAULT_LIMIT        = 5;
const VECTOR_WEIGHT        = 0.7;
const KEYWORD_WEIGHT       = 0.3;
const SIMILARITY_THRESHOLD = 0.20;

// Mapeia intent (do decision) para metadata.type (no Firestore)
const INTENT_TO_TYPE = {
  INTEGRATIONS:    "integration",
  PRICING:         "pricing",
  PRODUCT_FEATURE: "product_feature",
  COMPARISON:      "comparison",
  SUPPORT:         "support",
  COMPANY_INFO:    "company_info",
};

// ── Keyword Score ────────────────────────────────────────────────────────────

/**
 * Score léxico simples entre query e texto do chunk (precision-based).
 *
 * @param {string} query
 * @param {string} chunkText
 * @returns {number} 0–1
 */
function keywordScore(query, chunkText) {
  if (!query || !chunkText) return 0;

  const stopwords = new Set(["o","a","os","as","de","da","do","em","e","é","um","uma","que","com","para","por","no","na","ao","às"]);

  const tokenize = (s) =>
    s.toLowerCase()
      .replace(/[^\w\sáéíóúâêîôûãõàèìòùç]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopwords.has(w));

  const qTokens = new Set(tokenize(query));
  const cTokens = new Set(tokenize(chunkText));

  if (qTokens.size === 0) return 0;

  let matches = 0;
  for (const t of qTokens) {
    if (cTokens.has(t)) matches++;
  }

  return matches / qTokens.size;
}

// ── Busca vetorial auxiliar ──────────────────────────────────────────────────

async function vectorFetch(vec, typeFilter, fetchLimit) {
  const collection = db.collection("knowledge_chunks");

  const runBase = () =>
    collection
      .select("topic", "content", "metadata", "rag_distance")
      .findNearest("embedding", FieldValue.vector(vec), {
        limit: fetchLimit,
        distanceMeasure: "COSINE",
        distanceResultField: "rag_distance",
      })
      .get();

  if (typeFilter) {
    try {
      return await collection
        .where("metadata.type", "==", typeFilter)
        .select("topic", "content", "metadata", "rag_distance")
        .findNearest("embedding", FieldValue.vector(vec), {
          limit: fetchLimit,
          distanceMeasure: "COSINE",
          distanceResultField: "rag_distance",
        })
        .get();
    } catch {
      console.warn(`[rag] Índice filtrado indisponível para "${typeFilter}", buscando sem filtro`);
    }
  }

  return runBase();
}

// ── searchRAG ────────────────────────────────────────────────────────────────

/**
 * Busca RAG com score híbrido (vector + keyword) e filtro por intent.
 *
 * @param {string} userQuery
 * @param {number} [limit=DEFAULT_LIMIT]
 * @param {string} [intent]
 * @returns {Promise<string[]>}
 */
export async function searchRAG(userQuery, limit = DEFAULT_LIMIT, intent) {
  if (!userQuery || typeof userQuery !== "string") return [];

  try {
    // 1. Gerar embedding da query
    const vec = await embed(userQuery);
    if (!vec) {
      console.warn("[rag] Falha ao gerar embedding");
      return [];
    }

    const typeFilter = intent ? (INTENT_TO_TYPE[intent] || null) : null;
    const fetchLimit = Math.ceil(limit * 2); // busca mais para re-ranquear

    // 2. Busca vetorial (filtrada por intent se disponível)
    const snap = await vectorFetch(vec, typeFilter, fetchLimit);

    if (!snap || snap.empty) return [];

    // 3. Score híbrido
    const scored = [];

    for (const doc of snap.docs) {
      const data       = doc.data() || {};
      const distance   = data.rag_distance ?? 1;
      const similarity = Math.max(0, 1 - distance);
      // Antes do `if (similarity < SIMILARITY_THRESHOLD) continue;`
      console.log(`[rag] doc: ${data.topic} | distance=${distance.toFixed(3)} | similarity=${similarity.toFixed(3)}`);
      const text    = String(data.content ?? data.texto ?? data.full_text ?? data.text ?? "");
      const kwScore = keywordScore(userQuery, text);
      const hybrid  = VECTOR_WEIGHT * similarity + KEYWORD_WEIGHT * kwScore;

      scored.push({ data, hybrid, similarity, kwScore });
    }

    // 4. Re-rank e top-N
    scored.sort((a, b) => b.hybrid - a.hybrid);
    const topChunks = scored.slice(0, limit);

    topChunks.forEach(({ data, hybrid, similarity, kwScore }) => {
      console.log(
        `[rag] hybrid=${hybrid.toFixed(2)} vec=${similarity.toFixed(2)} kw=${kwScore.toFixed(2)} | ${data.topic ?? "?"}`
      );
    });

    return topChunks.map(({ data }) => formatChunk(data));
  } catch (err) {
    console.error("[rag] Erro:", err?.message);
    return [];
  }
}

// ── searchMultipleRAG ────────────────────────────────────────────────────────

/**
 * Busca múltiplas queries (cada uma com seu intent) e retorna resultado
 * concatenado e deduplicado.
 *
 * @param {Array<{intent: string, query: string}>} queries
 * @param {number} [limitPerQuery=2]
 * @returns {Promise<string>}
 */
export async function searchMultipleRAG(queries = [], limitPerQuery = 2) {
  if (!Array.isArray(queries) || queries.length === 0) return "";

  try {
    const results = await Promise.all(
      queries.map((q) =>
        q?.query
          ? searchRAG(q.query, limitPerQuery, q.intent)
          : Promise.resolve([]),
      ),
    );

    const unique = [...new Set(results.flat().filter(Boolean))];
    return unique.join("\n\n");
  } catch (err) {
    console.error("[rag] Erro multi-query:", err?.message);
    return "";
  }
}