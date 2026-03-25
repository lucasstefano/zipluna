/**
 * adapters/rag/chunkFormatter.js
 *
 * Formatação de chunks da base de conhecimento.
 * Função PURA — sem I/O.
 *
 * INTERFACE:
 *   formatChunk(data) → string
 */

/**
 * Formata um documento da coleção knowledge_chunks para exibição no prompt.
 *
 * @param {Object} data – documento do Firestore
 * @returns {string}
 */
export function formatChunk(data = {}) {
  const topic   = String(data.topic ?? data.topico ?? "Geral").trim() || "Geral";
  const content = String(
    data.content ?? data.texto ?? data.full_text ?? data.text ?? "",
  ).trim();

  return `[Tópico: ${topic}] ${content}`;
}