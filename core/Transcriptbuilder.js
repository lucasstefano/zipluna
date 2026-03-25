/**
 * core/transcriptBuilder.js
 *
 * Monta texto de transcrição da conversa para salvar no RD Station.
 * Função pura — sem I/O.
 *
 * Origem: buildConversationTranscript() no chat.js
 */

/**
 * Monta transcrição formatada da conversa.
 *
 * @param {Array}  history         — histórico de mensagens [{ role, text }]
 * @param {string} currentUserMsg  — mensagem atual do usuário
 * @param {string} currentModelReply — resposta atual do modelo
 * @returns {string} — transcrição formatada
 */
export function buildTranscript(history = [], currentUserMsg = "", currentModelReply = "") {
  const lines = [];

  for (const msg of history) {
    const role = msg?.role === "model" ? "🤖 Luna" : "👤 Lead";
    const text = String(msg?.text || "").trim();
    if (!text) continue;
    lines.push(`${role}: ${text}`);
  }

  if (String(currentUserMsg || "").trim()) {
    lines.push(`👤 Lead: ${String(currentUserMsg).trim()}`);
  }
  if (String(currentModelReply || "").trim()) {
    lines.push(`🤖 Luna: ${String(currentModelReply).trim()}`);
  }

  return lines.join("\n");
}