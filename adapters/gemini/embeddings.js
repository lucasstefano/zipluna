/**
 * adapters/gemini/embeddings.js
 *
 * Geração de embeddings para RAG via Gemini.
 *
 * INTERFACE:
 *   embed(text)     → number[] | null
 *   embedBatch(texts) → Array<number[] | null>
 */

import { ai, MODELS } from "./client.js";

/**
 * Gera embedding para um texto.
 *
 * @param {string} text
 * @returns {Promise<number[]|null>}
 */
export async function embed(text) {
  if (!text || typeof text !== "string") return null;

  try {
    const result = await ai.models.embedContent({
      model:    MODELS.EMBEDDING,
      contents: [{ parts: [{ text }] }],
    });

    return result?.embeddings?.[0]?.values || null;
  } catch (err) {
    console.warn("[embeddings] Falha ao gerar embedding:", err?.message);
    return null;
  }
}

/**
 * Gera embeddings em batch.
 *
 * @param {string[]} texts
 * @returns {Promise<Array<number[]|null>>}
 */
export async function embedBatch(texts) {
  if (!Array.isArray(texts)) return [];
  return Promise.all(texts.map((t) => embed(t)));
}