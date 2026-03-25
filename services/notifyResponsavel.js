/**
 * services/notifyResponsavel.js
 *
 * Notifica o responsável pelo deal no RD Station via WhatsApp 
 * quando um lead chega ao estágio FINALIZACAO.
 */

import axios from "axios";
import { rdGet } from "../adapters/rdstation/client.js";

// ── Config ──────────────────────────────────────────────────────

const NOTIFY_WPP_URL = process.env.URL_WPP;
const NOTIFY_WPP_SEC = process.env.URL_WPP_SECRET;


// =============================================================================
// BUSCA DE TELEFONE DO RESPONSÁVEL
// =============================================================================

async function fetchResponsavelPhone(responsavelId) {
  if (!responsavelId) return null;

  try {
    const data = await rdGet(`/users/${responsavelId}`);
    const user = data?.user || data;

    const raw =
      user?.phone      ||
      user?.mobile     ||
      user?.cell_phone ||
      user?.phones?.[0] ||
      null;

    if (!raw) {
      console.warn(`[notifyResponsavel] Responsável ${responsavelId} não tem telefone cadastrado no RD.`);
      return null;
    }

    return String(raw).replace(/\D/g, "");
  } catch (err) {
    console.warn(`[notifyResponsavel] Falha ao buscar usuário ${responsavelId}:`, err?.message);
    return null;
  }
}

// =============================================================================
// MONTAGEM DO RESUMO
// =============================================================================

function buildNotificationMessage(leadData, dealId) {
  const contato = leadData?.dados_contato || {};
  const nome    = contato.nome || leadData?.nome_deal || "Lead sem nome";
  const tel     = contato.telefone || contato.phone || "—";

  const linhas = [
    `👋 *Oi! Aqui é a Luna.*`,
    ``,
    `Um lead acabou de finalizar o fluxo de resgate e está disponível pra você! 🚀`,
    ``,
    `*📋 Dados do lead:*`,
    `• Nome: ${nome}`,
    `• Telefone: ${tel}`,
    leadData.imobiliaria_ou_corretor ? `• Tipo: ${leadData.imobiliaria_ou_corretor}` : null,
    leadData.dores_principais ? `• Principal dor: ${leadData.dores_principais}` : null,
    leadData.qual_o_desejo_do_cliente_crm_ou_site ? `• Desejo: ${leadData.qual_o_desejo_do_cliente_crm_ou_site}` : null,
    leadData.qual_sistema_voce_usa ? `• Sistema atual: ${leadData.qual_sistema_voce_usa}` : null,
    leadData.quantidade_de_usuarios ? `• Usuários: ${leadData.quantidade_de_usuarios}` : null,
    leadData.website ? `• Site: ${typeof leadData.website === "string" ? leadData.website : leadData.website?.url}` : null,
    ``,
    leadData.conversation_summary ? `*📝 Resumo da conversa:*\n${leadData.conversation_summary}` : null,
    ``,
    `🔗 Deal RD: https://crm.rdstation.com/deals/${dealId}`,
  ];

  return linhas.filter((l) => l !== null).join("\n");
}

// =============================================================================
// ENVIO VIA WHATSAPP
// =============================================================================

async function sendViaWhatsApp(name, phone) {
  if (!NOTIFY_WPP_URL) {
    console.warn("[notifyResponsavel] NOTIFY_RESPONSAVEL_WPP_URL não configurada. Envio abortado.");
    return;
  }

  try {
    const res = await axios.post(
      NOTIFY_WPP_URL,
      { followup: true, to: phone, text:  "lead_registrado", nome: name },
      { headers: { "x-followup-secret": NOTIFY_WPP_SEC }, timeout: 15000 }
    );
    console.log(`[notifyResponsavel] ✅ Notificação WPP enviada para ${phone} (Status: ${res.status})`);
  } catch (err) {
    console.warn(`[notifyResponsavel] Falha ao enviar WPP webhook para ${phone}:`, err?.response?.data || err?.message);
  }
}

// =============================================================================
// ENTRY POINT
// =============================================================================

export async function notifyResponsavel({ dealId, responsavelId, leadData, origin }) {
  if (!dealId || !responsavelId) {
    console.warn("[notifyResponsavel] dealId ou responsavelId ausente — notificação abortada.");
    return;
  }

  try {
    const phone   = await fetchResponsavelPhone(responsavelId);
    const name    = leadData?.dados_contato?.nome || "Lead";

    console.log(`[notifyResponsavel] Deal: ${dealId} | Responsável: ${responsavelId} | Tel: ${phone || "não encontrado"}`);

    if (!phone) {
      console.log(`[notifyResponsavel] 🟡 Sem telefone para notificar o responsável. dealId=${dealId}`);
      return;
    }

    // Envio direto para o WhatsApp
    await sendViaWhatsApp(name, phone);

  } catch (err) {
    console.warn("[notifyResponsavel] Erro na notificação:", err?.message);
  }
}