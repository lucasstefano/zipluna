/**
 * services/firstResponseHandler.js
 *
 * Ações executadas quando o lead responde pela PRIMEIRA VEZ ao resgate.
 * Tudo roda em paralelo (Promise.allSettled) para não bloquear a resposta.
 *
 * Dependências:
 *   adapters/firebase/leadStore.js     → marcar resgate.ativo = false
 *   adapters/firebase/followupStore.js → cancelar followups pendentes
 *   adapters/rdstation/dealSync.js     → adicionar anotação no RD
 *   adapters/firebase/connection.js    → acesso direto ao Firestore
 */

import * as leadStore        from "../adapters/firebase/leadStore.js";
import * as followupStore    from "../adapters/firebase/followupStore.js";
import { adicionarAnotacao } from "../adapters/rdstation/dealSync.js";
import { db, TS }            from "../adapters/firebase/connection.js";

const FIRESTORE_COLLECTION = process.env.FIRESTORE_COLLECTION;
/**
 * @param {Object} opts
 * @param {string|null} opts.leadId   — ID do lead no Firestore
 * @param {string}      opts.userId   — ID do usuário (phone)
 * @param {string}      opts.origin   — origem da mensagem
 * @param {string|null} opts.rdDealId — ID do deal no RD Station
 */
export async function handle({ leadId, userId, origin, rdDealId }) {
  const ops = [];

  // 1. Marcar resgate.ativo = false no lead
  if (leadId) {
    ops.push(
      leadStore.update(leadId, {
        resgate: {
          ativo:        false,
          respondeu_em: TS(),
          status:       "RESPONDEU",
        },
      }, origin).catch((err) =>
        console.warn("[firstResponse] Falha ao desligar resgate.ativo:", err?.message)
      )
    );
  }

  // 3. Cancelar followups pendentes
  ops.push(
    followupStore.cancel(userId, "resgate_lead_respondeu").catch((err) =>
      console.warn("[firstResponse] Falha ao cancelar followup:", err?.message)
    )
  );

  // 4. Anotação no RD Station
  if (rdDealId) {
    ops.push(
      adicionarAnotacao({
        dealId: rdDealId,
        texto:  "[LUNA] Lead respondeu ao disparo de resgate via WhatsApp.",
      }).catch((err) =>
        console.warn("[firstResponse] Falha ao anotar no RD:", err?.message)
      )
    );
  }

  // 5. Marcar "em_conversa" no luna_fluxo_resgate
  //    O sweeper monitora este status para encontrar conversas que pararam no meio.
  //    merge: true garante que não sobrescreve phone, name, status "finished", etc.
  if (rdDealId) {
    ops.push(
      db.collection(FIRESTORE_COLLECTION).doc(String(rdDealId)).set(
        {
          status:              "em_conversa",
          conversa_stage:      "ABERTURA",
          conversa_iniciada_em: TS(),
          updatedAt:           TS(),
        },
        { merge: true }
      ).catch((err) =>
        console.warn("[firstResponse] Falha ao marcar em_conversa:", err?.message)
      )
    );
  }

  await Promise.allSettled(ops);
}