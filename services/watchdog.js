/**
 * agents/resgate/sweeperHandler.js
 */

import axios from "axios";
import * as sessionStore from "../adapters/firebase/sessionStore.js";
import { syncDesfecho } from "./rdSyncService.js";
import { cancelAllPendingTasks } from "./taskCleanup.js";
import { generate as generateSummary } from "./summaryGenerator.js";
import { buildTranscript } from "../core/Transcriptbuilder.js";
import { db } from "../adapters/firebase/connection.js";

const URL_WPP = process.env.URL_WPP;
const URL_WPP_SECRET = process.env.URL_WPP_SECRET;
const FLUXO_COL = process.env.FIRESTORE_COLLECTION || "luna_fluxo_resgate";

// Janela do WhatsApp: 23h58 em ms (aprox. 86.280.000 ms)
const WINDOW_MS = (23 * 60 + 58) * 60 * 1000;

const FOLLOWUP_MSG = "Oi, tudo bem? Estou aqui caso você precise de algo ou queira continuar o papo!";

/**
 * Auxiliar para converter diferentes formatos de data (Firestore Timestamp, ISO String, ms) em Milissegundos
 */
function getMs(dateValue) {
  if (!dateValue) return 0;
  
  // Se for Timestamp do Firestore (possui método toDate)
  if (typeof dateValue.toDate === 'function') {
    return dateValue.toDate().getTime();
  }
  
  // Se for Seconds/Nanoseconds (objeto plano do Firestore vindo via JSON)
  if (dateValue._seconds) {
    return dateValue._seconds * 1000;
  }

  // Fallback para String ou Number
  const parsed = new Date(dateValue).getTime();
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * @param {Object} opts
 * @returns {Promise<{ action: string, reply: string[] | null }>}
 */
export async function handleSweeper({ userId, origin, sessionData, leadData, phone, lastUserMsgAt, history }) {
  const stage = sessionData.current_stage || "ABERTURA";
  const dealId = sessionData.resgate_deal_id || sessionData.rd_deal_id;
  const followupCount = sessionData.watchdog_followup_count || 0;

  // ── Stages negativos: encerrar sempre ──────────────────────────────────────
  if (stage === "OBJECAO" || stage === "MOTIVO_DESISTENCIA") {
    console.log(`[sweeperHandler] Encerrando ${userId} | stage=${stage}`);

    await cancelAllPendingTasks(dealId).catch(() => {});

    if (history?.length) {
      const summary = await generateSummary(history, leadData).catch(() => "");
      const transcript = buildTranscript(history, "", "");
      leadData.conversation_summary = summary;
      leadData.conversation_history_text = transcript;
    }

    await syncDesfecho(
      sessionData.lead_id || dealId,
      {
        ...leadData,
        resgate: {
          ...leadData.resgate,
          motivo_perda_label: "Sem retorno após contato (watchdog)",
        },
      },
      origin,
      { isDesistencia: true, isSuccess: false }
    );

    await sessionStore.update(userId, null, {
      session_status: "CLOSED",
      current_stage: "ENCERRADO",
      watchdog_closed_at: new Date().toISOString(),
      watchdog_close_reason: `sweeper_autoclose_${stage}`,
    }, origin);

    // ← fix 3: tira o doc do radar do sweeper para não lopar
    if (dealId) {
      await db.collection(FLUXO_COL).doc(String(dealId)).set(
        { status: "encerrado_watchdog", updatedAt: new Date() },
        { merge: true }
      ).catch(e => console.warn(`[sweeperHandler] Falha ao fechar fluxo deal=${dealId}:`, e.message));
    }

    return { action: "closed", reply: null };
  }

  // ── Stages neutros (Followup) ─────────────────────────────────────────────
  const eligibleStages = new Set(["ABERTURA", "APROFUNDAMENTO", "QUALIFICACAO", "EXPLORACAO"]);

  if (eligibleStages.has(stage)) {
    // Já mandou a única batida → skip
    if (followupCount >= 1) {
      console.log(`[sweeperHandler] ${userId} já recebeu followup — skip.`);
      return { action: "skip", reply: null };
    }

    const agora = Date.now();
    const ultimaMsgMs = getMs(lastUserMsgAt);
    
    // Se não temos data da última mensagem, evitamos disparar indevidamente
    if (ultimaMsgMs === 0) {
      console.log(`[sweeperHandler] ${userId} sem lastUserMsgAt válido — skip.`);
      return { action: "skip", reply: null };
    }

    const diffMs = agora - ultimaMsgMs;
    const dentroJanela = diffMs < WINDOW_MS;

    console.log(`[sweeperHandler] Debug ${userId}: Diff=${(diffMs / 3600000).toFixed(2)}h | Janela=${dentroJanela}`);

    if (!dentroJanela) {
      console.log(`[sweeperHandler] ${userId} fora da janela de 24h — skip total.`);
      return { action: "skip", reply: null };
    }

    // Dentro da janela, nunca mandou → 1 batida única
    console.log(`[sweeperHandler] Enviando followup único para ${userId}`);

    await axios.post(
      URL_WPP,
      { to: phone, text: FOLLOWUP_MSG, followup: false }, // ← adiciona isso
      { headers: { "x-followup-secret": URL_WPP_SECRET }, timeout: 15000 }
    ).catch(e => console.warn(`[sweeperHandler] Falha ao enviar followup para ${userId}:`, e.message));

    await sessionStore.update(userId, null, {
      watchdog_followup_count: 1,
      watchdog_last_followup_at: new Date().toISOString(),
      // Marcamos como fechado para o sweeper não pegar mais, 
      // mas o status da sessão continua ACTIVE para o usuário responder
      watchdog_closed_at: new Date().toISOString(), 
      watchdog_close_reason: "sweeper_followup_sent",
    }, origin);

    // Atualiza status no fluxo de resgate para controle administrativo
    if (dealId) {
      await db.collection(FLUXO_COL).doc(String(dealId)).set(
        { status: "fup_enviado", updatedAt: new Date() },
        { merge: true }
      ).catch(e => console.warn(`[sweeperHandler] Falha ao atualizar fluxo deal=${dealId}:`, e.message));
    }

    return { action: "followup", reply: [FOLLOWUP_MSG] };
  }

  return { action: "skip", reply: null };
}