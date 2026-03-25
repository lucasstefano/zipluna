/**
 * services/snoozeService.js
 *
 * Lógica de snooze por pedido do lead.
 *
 * REGRAS:
 *   - Lead pede para ser contatado em X minutos (mínimo: 1 minuto).
 *
 *   - Se X < 24h (< 1440 min) — SNOOZE RÁPIDO:
 *       1. NÃO cancela nem conclui tarefas — fluxo principal intacto
 *       2. Posterga a task original somando X minutos ao scheduleTime restante
 *       3. Cria task WPP para agora + X min (lembrete direto, sem template)
 *       4. Anotação no RD
 *       5. Atualiza Firestore: só ultimo_snooze, TP não muda
 *
 *   - Se 24h ≤ X ≤ 6 meses — SNOOZE NORMAL:
 *       1. Cancela Cloud Task pendente
 *       2. Conclui tarefas visuais no RD
 *       3. Anotação no RD
 *       4. Agenda Cloud Task para TP(atual+1) via WORKER_URL
 *       5. Cria tarefa visual no RD pro TP(atual+1)
 *       6. Atualiza Firestore: status="active", currentTp=proximoTp
 *
 *   - Se X > 6 meses — SNOOZE LONGO:
 *       1. Cancela Cloud Task pendente
 *       2. Conclui tarefas visuais no RD
 *       3. Anotação no RD
 *       4. Marca deal como PERDIDO
 *       5. Finaliza fluxo no Firestore
 *
 * INTERFACE:
 *   handleSnooze({ dealId, snoozeMinutos, currentTp, leadData, origin, userId, phone, summary })
 */

import { Firestore, FieldValue } from "@google-cloud/firestore";
import { CloudTasksClient }      from "@google-cloud/tasks";
import { DateTime }              from "luxon";
import axios                     from "axios";

import {
  marcarDealPerdido,
  addAnnotationInParts,
  criarTarefa,
} from "../adapters/rdstation/dealSync.js";
import { MOTIVOS_PERDA } from "../adapters/rdstation/fieldMapping.js";
import { getState, cancelCloudTask, concludeRDTasks } from "./taskCleanup.js";

// ── Config ──────────────────────────────────────────────────────

const db          = new Firestore();
const tasksClient = new CloudTasksClient();

const CONFIG = {
  GCP_PROJECT:          process.env.GCP_PROJECT,
  GCP_LOCATION:         process.env.GCP_LOCATION,
  TASKS_QUEUE:          process.env.GCP_QUEUE,
  WORKER_URL:           process.env.WORKER_URL,
  URL_WPP:              process.env.URL_WPP,
  URL_WPP_SECRET:       process.env.URL_WPP_SECRET,
  FIRESTORE_COLLECTION: process.env.FIRESTORE_COLLECTION,
  FIRESTORE_LOGS:       process.env.FIRESTORE_LOGS,
  DEFAULT_TIMEZONE:     process.env.DEFAULT_TIMEZONE,
  DEFAULT_HOUR:         process.env.DEFAULT_HOUR,
};

const MINUTOS_6_MESES = 6 * 30 * 24 * 60; // 259200 min

// ── Helpers de data ─────────────────────────────────────────────

const FERIADOS = [
  "01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25",
  "2025-03-03", "2025-03-04", "2025-04-18", "2025-06-19",
  "2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04",
];

function isWeekend(dt) { return dt.weekday === 6 || dt.weekday === 7; }
function isFeriado(dt) {
  const mmdd = dt.toFormat("MM-dd"), yyyymmdd = dt.toFormat("yyyy-MM-dd");
  return FERIADOS.includes(mmdd) || FERIADOS.includes(yyyymmdd);
}
function isDiaUtil(dt) { return !isWeekend(dt) && !isFeriado(dt); }

function calcularDataSnooze(minutos, timezone) {
  let dt = DateTime.now().setZone(timezone).plus({ minutes: minutos });

  if (minutos >= 1440) {
    dt = dt.set({ hour: CONFIG.DEFAULT_HOUR, minute: 0, second: 0, millisecond: 0 });
    while (!isDiaUtil(dt)) dt = dt.plus({ days: 1 });
  }

  return dt;
}

function toUnixSeconds(luxonDt) {
  return Math.floor(luxonDt.toMillis() / 1000);
}

function formatarPrazo(minutos) {
  if (minutos < 60)    return `${minutos} minuto${minutos !== 1 ? "s" : ""}`;
  if (minutos < 1440)  { const h = Math.round(minutos / 60);    return `${h} hora${h !== 1 ? "s" : ""}`; }
  if (minutos < 10080) { const d = Math.round(minutos / 1440);  return `${d} dia${d !== 1 ? "s" : ""}`; }
  if (minutos < 43200) { const s = Math.round(minutos / 10080); return `${s} semana${s !== 1 ? "s" : ""}`; }
  const m = Math.round(minutos / 43200);
  return `${m} ${m !== 1 ? "meses" : "mês"}`;
}

// =============================================================================
// ENTRY POINT
// =============================================================================

export async function handleSnooze({
  dealId,
  snoozeMinutos,
  currentTp,
  leadData,
  origin,
  userId,
  phone,
  summary,
}) {
  if (!dealId) {
    console.warn("[snoozeService] handleSnooze: dealId ausente — abortando.");
    return;
  }

  const minutos    = Math.max(1, Math.round(snoozeMinutos || 1440));
  const tpAtual    = Number(currentTp || 1);
  const isLongo    = minutos > MINUTOS_6_MESES;
  const isRapido   = minutos < 1440;
  const labelPrazo = formatarPrazo(minutos);

  console.log(
    `[snoozeService] Snooze: ${minutos} min (${labelPrazo}) | dealId=${dealId} | tpAtual=${tpAtual} | ` +
    `tipo=${isLongo ? "PERDA (>6m)" : isRapido ? "RÁPIDO (<24h)" : `REAGENDAR TP${tpAtual + 1}`}`
  );

  // 1. Ler estado Firestore (pegar pendingTaskName)
  const estado = await getState(dealId);

  // 2. Anotação no RD
  try {
    const nome        = leadData?.dados_contato?.nome || "Lead";
    const dataRetorno = calcularDataSnooze(minutos, CONFIG.DEFAULT_TIMEZONE).toFormat(
      minutos >= 1440 ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm"
    );

    const header = isLongo
      ? `[LUNA - SNOOZE LONGO] — ${nome} pediu para retomar em ${labelPrazo} (${dataRetorno}). Deal marcado como PERDIDO (prazo > 6 meses).`
      : isRapido
        ? `[LUNA - SNOOZE RÁPIDO] — ${nome} pediu lembrete em ${labelPrazo} (${dataRetorno}). TP atual mantido.`
        : `[LUNA - SNOOZE] — ${nome} pediu para retomar em ${labelPrazo}. Retorno agendado para ${dataRetorno} como TP${tpAtual + 1}.`;

    const blocks = [];
    if (summary) blocks.push(`Resumo: ${summary}`);

    await addAnnotationInParts({ dealId, header, blocks });
  } catch (err) {
    console.warn("[snoozeService] Anotação falhou (não crítico):", err?.message);
  }

  // 3. Decisão por tipo de snooze
  if (isLongo) {
    // > 6 meses: cancela tudo e marca como perdido
    await cancelCloudTask(estado?.pendingTaskName);
    await concludeRDTasks(dealId);
    await handleSnoozeLongo(dealId, minutos, labelPrazo, leadData);
    await finalizarFluxoSnooze(dealId, minutos, tpAtual);

  } else if (!isRapido) {
    // 24h–6 meses: cancela task atual, avança TP
    await cancelCloudTask(estado?.pendingTaskName);
    await concludeRDTasks(dealId);
    const novaTaskName = await agendarSnoozeNormal(dealId, minutos, tpAtual, leadData, phone, userId);
    await atualizarFluxoSnooze(dealId, minutos, tpAtual, novaTaskName);

  } else {
    // < 24h: NÃO cancela nada — posterga task original + cria lembrete WPP
    await handleSnoozeRapido(dealId, minutos, leadData, phone, estado);
  }

  // 4. Log
  await registrarLog(dealId, tpAtual, isLongo ? "SNOOZE_PERDA" : isRapido ? "SNOOZE_RAPIDO" : "SNOOZE_AGENDADO", {
    snooze_minutos: minutos,
    snooze_label:   labelPrazo,
    tp_atual:       tpAtual,
    proximo_tp:     !isRapido && !isLongo ? tpAtual + 1 : null,
    tipo:           isLongo ? "perda_prazo_longo" : isRapido ? "lembrete_rapido" : "reagendamento_ativo",
    motivo:         isLongo ? "prazo_maior_6_meses" : isRapido ? `lembrete_${labelPrazo}` : `reagendado_${labelPrazo}_tp${tpAtual + 1}`,
    taskCancelada:  isRapido ? null : estado?.pendingTaskName || null,
  });
}

// =============================================================================
// SNOOZE RÁPIDO — < 24h
// Não avança TP. Posterga task original + cria lembrete WPP.
// =============================================================================

async function handleSnoozeRapido(dealId, minutos, leadData, phone, estado) {
  const timezone    = CONFIG.DEFAULT_TIMEZONE;
  const nome        = leadData?.dados_contato?.nome || "";
  const labelPrazo  = formatarPrazo(minutos);
  const queuePath   = tasksClient.queuePath(CONFIG.GCP_PROJECT, CONFIG.GCP_LOCATION, CONFIG.TASKS_QUEUE);
  const wppSeconds  = Math.floor(DateTime.now().setZone(timezone).plus({ minutes: minutos }).toMillis() / 1000);
  const wppTaskName = `${queuePath}/tasks/wpp-${dealId}-${wppSeconds}`;

  // ── 1. Postergar task original ────────────────────────────────────────────
  const pendingTaskName = estado?.pendingTaskName;
  if (pendingTaskName) {
    try {
      const [existingTask] = await tasksClient.getTask({ name: pendingTaskName });
      const originalSeconds = existingTask?.scheduleTime?.seconds
        ? Number(existingTask.scheduleTime.seconds)
        : wppSeconds; // fallback: trata como se fosse agora

      const novoSchedule = originalSeconds + minutos * 60;

      // Renomeia a task trocando o timestamp no final do nome
      const basePath   = pendingTaskName.split("/tasks/")[0];
      const nomeAntigo = pendingTaskName.split("/tasks/")[1];
      const nomeNovo   = nomeAntigo.replace(/-(\d+)$/, `-${novoSchedule}`);
      const novoTaskName = `${basePath}/tasks/${nomeNovo}`;

      await cancelCloudTask(pendingTaskName);

      const [recriadaResponse] = await tasksClient.createTask({
        parent: queuePath,
        task: {
          name:         novoTaskName,
          httpRequest:  existingTask.httpRequest,
          scheduleTime: { seconds: novoSchedule },
        },
      });

      await db.collection(CONFIG.FIRESTORE_COLLECTION).doc(dealId).update({
        pendingTaskName: recriadaResponse.name,
        updatedAt:       FieldValue.serverTimestamp(),
        ultimo_snooze: {
          tipo:           "rapido",
          snooze_minutos: minutos,
          snooze_label:   labelPrazo,
          agendado_em:    FieldValue.serverTimestamp(),
        },
      });

      console.log(`[snoozeService] ✅ Task original postergada +${minutos}min → ${recriadaResponse.name}`);
    } catch (err) {
      console.warn(`[snoozeService] Não foi possível postergar task original:`, err?.message);
    }
  } else {
    console.warn(`[snoozeService] Snooze rápido sem pendingTaskName — só cria lembrete WPP.`);
  }

  // ── 2. Criar task WPP (lembrete ao lead) ──────────────────────────────────
  const texto = nome
    ? `Oi, ${nome}! A gente tinha combinado de continuar aqui, tô por aqui quando quiser retomar 😊`
    : "Oi! A gente tinha combinado de continuar aqui, tô por aqui quando quiser retomar 😊";

  const wppPayload = JSON.stringify({
    followup: false,
    to:       phone || null,
    text:     texto,
    nome,
  });

  try {
    const [wppResponse] = await tasksClient.createTask({
      parent: queuePath,
      task: {
        name: wppTaskName,
        httpRequest: {
          httpMethod: "POST",
          url:        CONFIG.URL_WPP,
          headers:    {
            "Content-Type":      "application/json",
            "x-followup-secret": CONFIG.URL_WPP_SECRET,
          },
          body: Buffer.from(wppPayload).toString("base64"),
        },
        scheduleTime: { seconds: wppSeconds },
      },
    });
    console.log(`[snoozeService] ✅ Cloud Task WPP agendada (lembrete ${labelPrazo}): ${wppResponse.name}`);
  } catch (err) {
    if (err.code === 6) {
      console.log(`[snoozeService] Cloud Task WPP já existe (ok).`);
    } else {
      console.error(`[snoozeService] ❌ Falha ao agendar Cloud Task WPP:`, err?.message);
      throw err;
    }
  }
}

// =============================================================================
// SNOOZE NORMAL — 24h até 6 meses
// Avança TP via WORKER_URL.
// =============================================================================

async function agendarSnoozeNormal(dealId, minutos, tpAtual, leadData, phone, userId) {
  const timezone        = CONFIG.DEFAULT_TIMEZONE;
  const dtFuturo        = calcularDataSnooze(minutos, timezone);
  const proximoTp       = tpAtual + 1;
  const nome            = leadData?.dados_contato?.nome || "";
  const queuePath       = tasksClient.queuePath(CONFIG.GCP_PROJECT, CONFIG.GCP_LOCATION, CONFIG.TASKS_QUEUE);
  const scheduleSeconds = toUnixSeconds(dtFuturo);
  const nomeTask        = `deal-${dealId}-tp${proximoTp}-${scheduleSeconds}`;
  const taskName        = `${queuePath}/tasks/${nomeTask}`;

  const payload = JSON.stringify({
    dealId,
    name:             nome,
    phone:            phone || null,
    tp:               proximoTp,
    snoozeCount:      0,
    lastLunaActionAt: null,
    timezone,
    from_snooze:      true,
    snooze_minutos:   minutos,
  });

  const task = {
    name: taskName,
    httpRequest: {
      httpMethod: "POST",
      url:        CONFIG.WORKER_URL,
      headers:    { "Content-Type": "application/json" },
      body:       Buffer.from(payload).toString("base64"),
    },
    scheduleTime: { seconds: scheduleSeconds },
  };

  try {
    const [response] = await tasksClient.createTask({ parent: queuePath, task });
    console.log(`[snoozeService] ✅ Cloud Task agendada: TP${proximoTp} em ${dtFuturo.toISO()} — ${response.name}`);

    await criarTarefa({
      dealId,
      subject: `LUNA RESGATE 2.0 - TP${proximoTp} (SNOOZE)`,
      date:    dtFuturo.toISODate(),
    });

    return response.name;
  } catch (err) {
    if (err.code === 6) {
      console.log(`[snoozeService] Cloud Task TP${proximoTp} já existe (ok).`);
      await criarTarefa({
        dealId,
        subject: `LUNA RESGATE 2.0 - TP${proximoTp} (SNOOZE)`,
        date:    dtFuturo.toISODate(),
      });
      return taskName;
    }
    console.error(`[snoozeService] ❌ Falha ao agendar Cloud Task:`, err?.message);
    throw err;
  }
}

// =============================================================================
// SNOOZE LONGO — > 6 meses
// =============================================================================

async function handleSnoozeLongo(dealId, minutos, labelPrazo, leadData) {
  const motivoId    = MOTIVOS_PERDA.CLIENTE_OPTOU_POR_NAO_REALIZAR_O_PROJETO;
  const nome        = leadData?.dados_contato?.nome || "Lead";
  const comentarios = `Snooze longo: ${nome} pediu retomar em ${labelPrazo} (> 6 meses). Marcado como perdido automaticamente.`;

  try {
    await marcarDealPerdido(dealId, motivoId, comentarios);
    console.log(`[snoozeService] ✅ Deal ${dealId} marcado como PERDIDO (snooze ${labelPrazo})`);
  } catch (err) {
    console.error(`[snoozeService] ❌ Falha ao marcar deal como perdido:`, err?.message);
    throw err;
  }
}

// =============================================================================
// FIRESTORE — atualizar / finalizar fluxo
// =============================================================================

async function atualizarFluxoSnooze(dealId, minutos, tpAtual, novaTaskName) {
  const proximoTp = tpAtual + 1;
  try {
    await db.collection(CONFIG.FIRESTORE_COLLECTION).doc(dealId).update({
      status:          "active",
      currentTp:       proximoTp,
      pendingTaskName: novaTaskName || null,
      snoozeCount:     0,
      updatedAt:       FieldValue.serverTimestamp(),
      ultimo_snooze: {
        tipo:           "normal",
        snooze_minutos: minutos,
        snooze_label:   formatarPrazo(minutos),
        tp_origem:      tpAtual,
        tp_destino:     proximoTp,
        agendado_em:    FieldValue.serverTimestamp(),
      },
    });
    console.log(`[snoozeService] Firestore: deal ${dealId} | status=active | TP ${tpAtual}→${proximoTp}`);
  } catch (err) {
    console.warn(`[snoozeService] Falha ao atualizar Firestore (snooze normal):`, err?.message);
  }
}

async function finalizarFluxoSnooze(dealId, minutos, tpAtual) {
  try {
    await db.collection(CONFIG.FIRESTORE_COLLECTION).doc(dealId).update({
      status:          "finished",
      updatedAt:       FieldValue.serverTimestamp(),
      motivoFim:       "snooze_longo_perda",
      finalizadoEm:    FieldValue.serverTimestamp(),
      pendingTaskName: null,
      desfecho: {
        tipo:           "snooze_longo_perda",
        timestamp:      FieldValue.serverTimestamp(),
        motivo_label:   "snooze_longo_perda",
        motivo_id:      MOTIVOS_PERDA.CLIENTE_OPTOU_POR_NAO_REALIZAR_O_PROJETO,
        snooze_minutos: minutos,
        snooze_label:   formatarPrazo(minutos),
        tp_origem:      tpAtual,
        tp_destino:     null,
      },
    });
    console.log(`[snoozeService] Firestore: deal ${dealId} | status=finished | snooze longo`);
  } catch (err) {
    console.warn(`[snoozeService] Falha ao finalizar Firestore (snooze longo):`, err?.message);
  }
}

// =============================================================================
// LOG
// =============================================================================

async function registrarLog(dealId, tp, action, details = {}) {
  try {
    await db.collection(CONFIG.FIRESTORE_LOGS).add({
      dealId,
      tp:        tp ?? null,
      action:    String(action).toUpperCase(),
      status:    String(action).toUpperCase(),
      motivo:    details.motivo || null,
      timestamp: new Date(),
      details,
    });
  } catch (err) {
    console.warn(`[snoozeService] Falha ao gravar log:`, err?.message);
  }
}