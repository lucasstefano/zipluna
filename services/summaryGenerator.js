/**
 * services/summaryGenerator.js
 *
 * Gera resumo conciso da conversa para anotações no RD Station.
 *
 * Origem: summary.js
 *
 * Dependências:
 *   adapters/gemini/generate.js → gerar texto
 *   config/generation.js        → temperaturas e limites
 */

import { generate as geminiGenerate } from "../adapters/gemini/generate.js";
import { GENERATION } from "../config/generation.js";

const SYSTEM_PROMPT = `Você é um assistente especializado em resumir conversas de resgate/reativação de vendas.
Crie um resumo MUITO CONCISO (máximo 3 frases) da conversa abaixo, destacando:
- Perfil do lead (corretor autônomo, imobiliária, etc.)
- Principal necessidade ou dor
- Resultado do resgate (reativou, desistiu, etc.)
- Objeções ou motivos de recusa (se houver)
Use português claro e objetivo. Sem bold, itálico ou negrito.`;

/**
 * @param {Array}  history  — histórico de mensagens [{ role, text }]
 * @param {Object} leadData — dados do lead (para contexto, não usado diretamente no prompt)
 * @returns {Promise<string>} — resumo em até 3 frases
 */
export async function generate(history = [], leadData = {}) {
  try {
    return await geminiGenerate({
      userMessage:  "Resuma a conversa de resgate acima.",
      history,
      systemPrompt: SYSTEM_PROMPT,
      temperature:  GENERATION.TOKENS.TEMPERATURE_DETERMINISTIC,
      maxTokens:    GENERATION.TOKENS.MAX_TOKENS_SUMMARY,
      isJson:       false,
    });
  } catch (err) {
    console.error("[summaryGenerator] Erro:", err?.message);
    return "Resumo temporariamente indisponível.";
  }
}