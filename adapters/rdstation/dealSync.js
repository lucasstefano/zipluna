/**
 * adapters/rdstation/dealSync.js
 *
 * Operações de escrita no RD Station CRM.
 *
 * INTERFACE:
 *   criarDeal(payload)                          → Object | null
 *   adicionarAnotacao({ dealId, texto })        → Object | null
 *   atualizarNegociacao({ dealId, stageId, ... }) → Object
 *   marcarDealPerdido(dealId, motivoId, comentarios) → Object
 *   addAnnotationInParts({ dealId, header, blocks, maxLen? }) → void
 *   listarTarefas(dealId)                       → Task[]
 *   concluirTarefa(taskId)                      → Object | null
 *   criarTarefa({ dealId, subject, date })      → Object | null
 */

import { safeFetch, rdGet, rdPut, rdPost, ENDPOINTS } from "./client.js";

// =============================================================================
// OPERAÇÕES ATÔMICAS
// =============================================================================

/**
 * Cria uma nova negociação via Cloud Run endpoint.
 *
 * @param {Object} payload
 * @returns {Promise<Object|null>}
 */
export async function criarDeal(payload) {
  return rdPost(ENDPOINTS.CRIAR, payload);
}

/**
 * Adiciona anotação a uma negociação via Cloud Run endpoint.
 *
 * @param {Object} opts
 * @param {string} opts.dealId
 * @param {string} opts.texto
 * @returns {Promise<Object|null>}
 */
export async function adicionarAnotacao({ dealId, texto }) {
  if (!dealId || !texto) return null;
  return rdPost(ENDPOINTS.ANOTACAO, { dealId, texto });
}

/**
 * Atualiza uma negociação (move de etapa, altera campos, etc.).
 *
 * @param {Object} opts
 * @param {string} opts.dealId
 * @param {string} [opts.stageId] – ID da etapa destino
 * @param {Object} [opts.extra]   – campos adicionais para o deal
 * @returns {Promise<Object>}
 */

export async function atualizarNegociacao({ dealId, stageId, ...extra }) {
  if (!dealId) {
    console.warn("[dealSync] atualizarNegociacao sem dealId");
    return null;
  }

  const payload = {
    dealId: String(dealId),
    ...(stageId ? { idEtapa: String(stageId) } : {}),
    ...extra,
  };

  // V-- CHANGED FROM rdPost TO safeFetch WITH "PUT" --V
  const data = await safeFetch(ENDPOINTS.ATUALIZAR, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  console.log(`[dealSync] Deal ${dealId} atualizado via Cloud Run`, { stageId: stageId || null });
  return data;
}
/**
 * Marca uma negociação como perdida.
 *
 * @param {string} dealId
 * @param {string} motivoId – ID do motivo de perda
 * @param {string} [comentarios] – texto do win_loss_notes
 * @returns {Promise<Object>}
 */
export async function marcarDealPerdido(dealId, motivoId, comentarios) {
  if (!dealId) {
    console.warn("[dealSync] marcarDealPerdido sem dealId");
    return null;
  }

  const payload = {
    deal: {
      deal_status: "lost",
      ...(motivoId ? { deal_lost_reason_id: String(motivoId) } : {}),
      win_loss_notes: comentarios || "Perda via Resgate",
    },
  };

  const data = await rdPut(`/deals/${dealId}`, payload);
  console.log(`[dealSync] Deal ${dealId} marcado como PERDIDO`, { motivoId });
  return data;
}

// =============================================================================
// ANOTAÇÃO EM PARTES (texto longo)
// =============================================================================

/**
 * Quebra texto longo em partes e envia como múltiplas anotações (Ordem Invertida para UI).
 *
 * @param {Object} opts
 * @param {string} opts.dealId
 * @param {string} opts.header    – cabeçalho da anotação
 * @param {string[]} [opts.blocks] – blocos adicionais de texto
 * @param {number} [opts.maxLen=2500]
 */
export async function addAnnotationInParts({ dealId, header, blocks = [], maxLen = 2500 }) {
  const fullText = [header, ...blocks].filter(Boolean).join("\n\n");
  const parts    = splitTextIntoChunks(fullText, maxLen);

  if (!parts.length) return;

  if (parts.length === 1) {
    await adicionarAnotacao({ dealId, texto: parts[0] });
    return;
  }

  // Loop invertido: Envia a última parte primeiro. 
  // Assim, a Parte 1 será a última a ser enviada e ficará no topo da timeline.
  for (let i = parts.length - 1; i >= 0; i--) {
    await adicionarAnotacao({
      dealId,
      texto: `[PARTE ${i + 1}/${parts.length}]\n\n${parts[i]}`,
    });
  }
}

// =============================================================================
// TAREFAS VISUAIS (via API direta do RD)
// =============================================================================

/**
 * Lista todas as tarefas associadas a um deal.
 *
 * @param {string} dealId
 * @returns {Promise<Array>}
 */
export async function listarTarefas(dealId) {
  if (!dealId) return [];
  const data = await rdGet("/tasks", { deal_id: dealId });
  return data?.tasks || [];
}

/**
 * Marca uma tarefa como concluída.
 *
 * @param {string} taskId
 * @returns {Promise<Object|null>}
 */
export async function concluirTarefa(taskId) {
  if (!taskId) {
    console.warn("[dealSync] concluirTarefa sem taskId");
    return null;
  }
  const data = await rdPut(`/tasks/${taskId}`, { task: { done: true } });
  console.log(`[dealSync] Tarefa ${taskId} concluída`);
  return data;
}

/**
 * Cria uma tarefa visual no RD Station associada a um deal.
 *
 * @param {Object} opts
 * @param {string} opts.dealId
 * @param {string} opts.subject – título da tarefa
 * @param {string} [opts.date]  – data no formato "YYYY-MM-DD" (default: hoje)
 * @returns {Promise<Object|null>}
 */
export async function criarTarefa({ dealId, subject, date }) {
  if (!dealId || !subject) {
    console.warn("[dealSync] criarTarefa: dealId e subject são obrigatórios");
    return null;
  }

  const taskDate = date || new Date().toISOString().slice(0, 10);
  const token    = process.env.RD_TOKEN_CRM;

  const data = await safeFetch(`https://crm.rdstation.com/api/v1/tasks?token=${token}`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({
      task: {
        subject,
        date:    taskDate,
        deal_id: String(dealId),
      },
    }),
  });

  console.log(`[dealSync] Tarefa criada para deal ${dealId}: "${subject}" (${taskDate})`);
  return data;
}

// ── Helper interno ──────────────────────────────────────────────

function splitTextIntoChunks(text, maxLen = 2500) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  if (raw.length <= maxLen) return [raw];

  const chunks = [];
  let remaining = raw;

  while (remaining.length > maxLen) {
    let cut = remaining.lastIndexOf("\n", maxLen);
    if (cut < Math.floor(maxLen * 0.5)) cut = remaining.lastIndexOf(" ", maxLen);
    if (cut < Math.floor(maxLen * 0.5)) cut = maxLen;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}