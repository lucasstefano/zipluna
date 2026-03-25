/**
 * services/rdSyncService.js
 */

import {
  adicionarAnotacao,
  addAnnotationInParts,
  marcarDealPerdido,
  atualizarNegociacao
} from "../adapters/rdstation/dealSync.js";
import { 
  ETAPA_IDS, 
  resolveCrmEmUso, 
  normalizeSimNao // <-- Adicione a importação aqui
} from "../adapters/rdstation/fieldMapping.js";
import * as leadStore      from "../adapters/firebase/leadStore.js";
import { db, TS }          from "../adapters/firebase/connection.js";
import { getMotivoPerdaId, getMotivoPerdaLabel } from "./lossReasonHandler.js";
import { normalizePhone }  from "../core/phonenormalizer.js";
import { isTestOrigin }    from "../config/testOrigins.js";
import { cancelAllPendingTasks } from "./taskCleanup.js";

/**
 * Monta payload plano compatível com o endpoint atualizarCardRD do Cloud Run.
 * O endpoint lê campos avulsos (nome, tipo_lead, website, etc.) e constrói
 * os custom_fields internamente — não processa o array deal_custom_fields.
 *
 * Campos canônicos (Firestore) → nomes legados esperados pelo endpoint:
 *   imobiliaria_ou_corretor   → tipo_lead
 *   qual_sistema_voce_usa     → crm_atual
 *   dores_principais          → cenario_principal
 *   quantidade_de_usuarios    → qtd_usuarios
 *   qual_o_desejo_do_cliente_crm_ou_site → desejo_cliente
 *   fora_crm_e_ou_site_o_cliente_precisa_de → outro_desejo
 */
function buildFlatPayload(leadDataFlat) {
  const d = leadDataFlat || {};

  const payload = {};

  // Campos com mapeamento de nome canônico → nome legado do endpoint
  if (d.imobiliaria_ou_corretor)                        payload.tipo_lead        = d.imobiliaria_ou_corretor;
  if (d.qual_sistema_voce_usa)                          payload.qual_sistema_voce_usa        = d.qual_sistema_voce_usa;
  if (d.dores_principais)                               payload.cenario_principal = d.dores_principais;
  if (d.quantidade_de_usuarios)                         payload.qtd_usuarios     = d.quantidade_de_usuarios;
  if (d.qual_o_desejo_do_cliente_crm_ou_site)           payload.desejo_cliente   = d.qual_o_desejo_do_cliente_crm_ou_site;
  if (d.fora_crm_e_ou_site_o_cliente_precisa_de)        payload.outro_desejo     = d.fora_crm_e_ou_site_o_cliente_precisa_de;
  // Compatibilidade retroativa com nome legado do campo
  if (!payload.outro_desejo && d.fora_crm_e_ou_site_o_cliente_tem_outro_desejo)
    payload.outro_desejo = d.fora_crm_e_ou_site_o_cliente_tem_outro_desejo;

  // Campos que mantêm o mesmo nome
  if (d.website)                       payload.website                      = d.website;
  if (d.timeline)                      payload.timeline                     = d.timeline;
  if (d.foi_indicacao) {
    payload.foi_indicacao = normalizeSimNao(d.foi_indicacao);
  }

  if (d.possui_creci) {
      payload.possui_creci = normalizeSimNao(d.possui_creci);
    }
  if (d.possui_crm) {
    payload.possui_crm = normalizeSimNao(d.possui_crm);
  }
  
  if (d.possui_site) {
    payload.possui_site = normalizeSimNao(d.possui_site);
  }
  
  // Estes dois aceitam a terceira opção (Em aquisição), então passamos `true`
  if (d.possui_dominio) {
    payload.possui_dominio = normalizeSimNao(d.possui_dominio, true);
  }
  
  if (d.possui_logo_identidade_visual) {
    payload.possui_logo_identidade_visual = normalizeSimNao(d.possui_logo_identidade_visual, true);
  }
  return payload;
}

const LUNA_FLUXO_RESGATE = process.env.FIRESTORE_COLLECTION;
const PLATAFORM_URL = process.env.PLATAFORM_URL;

function getMonitorLink(phone) {
  if (!phone) return null;
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return `${PLATAFORM_URL}/${normalized}`;
}

function buildResumo(leadData) {
  const parts = [];
  const c = leadData?.dados_contato || {};
  if (c.nome)                                                parts.push(`Nome: ${c.nome}`);

  // Campos canônicos alinhados ao RD
  const dores = leadData.dores_principais;
  if (dores)                                                 parts.push(`Dores mapeadas: ${dores}`);
  if (leadData.imobiliaria_ou_corretor)                      parts.push(`Perfil: ${leadData.imobiliaria_ou_corretor}`);
  if (leadData.quantidade_de_usuarios)                       parts.push(`Volume de usuários: ${leadData.quantidade_de_usuarios}`);
  if (leadData.timeline)                                     parts.push(`Prazo (Timeline): ${leadData.timeline}`);
  if (leadData.qual_sistema_voce_usa)                        parts.push(`Sistema atual: ${leadData.qual_sistema_voce_usa}`);
  if (leadData.qual_o_desejo_do_cliente_crm_ou_site)         parts.push(`Objetivo principal: ${leadData.qual_o_desejo_do_cliente_crm_ou_site}`);

  return parts.join(" | ") || "Dados complementares indisponíveis";
}

function buildRDContextBlocks(leadData) {
  const blocks = [];
  const resumo = buildResumo(leadData);
  if (resumo)                              blocks.push(`[INFORMAÇÕES DO LEAD]\n${resumo}`);
  if (leadData?.conversation_summary)      blocks.push(`[RESUMO EXECUTIVO]\n${String(leadData.conversation_summary).trim()}`);
  if (leadData?.conversation_history_text) blocks.push(`[HISTÓRICO DE MENSAGENS]\n${String(leadData.conversation_history_text).trim()}`);
  return blocks.filter(Boolean);
}

async function salvarDesfechoNoFluxo(dealId, tipo, { motivoLabel, motivoId, tp } = {}) {
  if (!dealId) return;
  try {
    await db.collection(LUNA_FLUXO_RESGATE).doc(String(dealId)).set(
      {
        desfecho: {
          tipo,
          timestamp:    TS(),
          motivo_label: motivoLabel || null,
          motivo_id:    motivoId    || null,
          tp:           tp          || null,
        },
        status:    "finished",
        updatedAt: TS(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn(`[rdSyncService] Falha ao salvar desfecho: ${err?.message}`);
  }
}

export async function syncDesfecho(leadId, leadData, origin, stateResult = {}) {
  if (!leadId || !leadData) return;
  if (isTestOrigin(origin)) return;

  const rdId = leadData.rd_deal_id;
  if (!rdId) {
    console.warn(`[rdSyncService] Lead ${leadId} sem rd_deal_id`);
    return;
  }

  const { isDesistencia, isSuccess } = stateResult;

  const resgate     = leadData.resgate || {};
  const motivoResgate = Number(resgate.motivo_resgate) || 1;
  const phone       = leadData?.dados_contato?.telefone;

  try {
    if (isDesistencia && !resgate.rd_lost_marked) {
      const motivoPerdaId = resgate?.motivo_perda_id || getMotivoPerdaId(null, motivoResgate);
      const labelDesist   = resgate?.motivo_perda_label || getMotivoPerdaLabel(null, motivoResgate);
      const comentarios   = `Encerramento via fluxo de resgate. Motivo apontado: ${labelDesist}. Detalhes: ${buildResumo(leadData)}`;

      try {
        const leadDataFlat = {
          ...leadData,
          ...(leadData.dados_rd      || {}),
          ...(leadData.dados_conversa || {}),
        };
        await atualizarNegociacao({ 
          dealId:  rdId, 
          stageId: ETAPA_IDS.RESGATE,
          ...buildFlatPayload(leadDataFlat),
        });
      } catch (e) {
        console.error(`[rdSyncService] Erro ao mover deal para RESGATE:`, e?.message);
      }

      await marcarDealPerdido(rdId, motivoPerdaId, comentarios);

      const link = getMonitorLink(phone);
      if (leadData.conversation_history_text) {
        await addAnnotationInParts({
          dealId: rdId,
          header: `[HISTÓRICO COMPLETO DE MENSAGENS]`,
          blocks: [String(leadData.conversation_history_text).trim()],
        });
      }

      await addAnnotationInParts({
        dealId: rdId,
        header: [
          `[LUNA - ENCERRAMENTO DE RESGATE]`,
          `O lead declinou a continuidade do atendimento.`,
          `Motivo registrado: ${labelDesist}.`,
          link ? `Acesso ao monitoramento: ${link}` : null,
        ].filter(Boolean).join("\n"),
        blocks: [
          `[INFORMAÇÕES DO LEAD]\n${buildResumo(leadData)}`,
          leadData.conversation_summary
            ? `[RESUMO EXECUTIVO]\n${String(leadData.conversation_summary).trim()}`
            : null,
        ].filter(Boolean),
      });
      
      await cancelAllPendingTasks(rdId).catch(err => 
        console.warn("[rdSyncService] Erro ao cancelar tarefas pendentes:", err?.message)
      )

      if (leadId && leadId !== rdId) {
        await leadStore.update(leadId, {
          resgate: {
            rd_lost_marked:    true,
            rd_lost_at:        new Date().toISOString(),
            rd_lost_reason_id: motivoPerdaId,
          },
        }, origin);
      }

      await salvarDesfechoNoFluxo(rdId, "desistencia", {
        motivoLabel: labelDesist, motivoId: motivoPerdaId, tp: resgate?.tp || null,
      });
      return;
    }

    if (isSuccess && !resgate.resgate_success_noted) {
      try {
        const leadDataFlat = {
          ...leadData,
          ...(leadData.dados_rd      || {}),
          ...(leadData.dados_conversa || {}),
        };
        await atualizarNegociacao({ 
          dealId:  rdId, 
          stageId: ETAPA_IDS.SUCESSO,
          ...buildFlatPayload(leadDataFlat),
        });
      } catch (e) {
        console.error(`[rdSyncService] Erro ao mover deal para Sucesso:`, e?.message);
      }

      const link = getMonitorLink(phone);
      if (leadData.conversation_history_text) {
        await addAnnotationInParts({
          dealId: rdId,
          header: `[HISTÓRICO COMPLETO DE MENSAGENS]`,
          blocks: [String(leadData.conversation_history_text).trim()],
        });
      }
      
      // 2️⃣ DEPOIS — resumo final com tudo junto
      await addAnnotationInParts({
        dealId: rdId,
        header: [
          `[LUNA - RESGATE BEM-SUCEDIDO]`,
          `O lead demonstrou interesse em retomar a negociação.`,
          `Status: Aguardando contato da equipe de vendas.`,
          link ? `Acesso ao monitoramento: ${link}` : null,
        ].filter(Boolean).join("\n"),
        blocks: [
          `[INFORMAÇÕES DO LEAD]\n${buildResumo(leadData)}`,
          leadData.conversation_summary
            ? `[RESUMO EXECUTIVO]\n${String(leadData.conversation_summary).trim()}`
            : null,
        ].filter(Boolean),
      });

      // Cancelar tarefas pendentes
      await cancelAllPendingTasks(rdId).catch(err => 
        console.warn("[rdSyncService] Erro ao cancelar tarefas pendentes:", err?.message)
      );

      await leadStore.update(leadId, {
        resgate: { resgate_success_noted: true },
      }, origin);

      await salvarDesfechoNoFluxo(rdId, "sucesso", { tp: resgate?.tp || null });
      return;
    }
  } catch (err) {
    console.error("[rdSyncService] Erro na sincronização:", err?.message);
  }
}