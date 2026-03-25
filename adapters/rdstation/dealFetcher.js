/**
 * adapters/rdstation/dealFetcher.js
 *
 * Busca negociações no RD Station e extrai campos normalizados.
 *
 * INTERFACE:
 *   fetchDeal(dealId)               → DealFields | {}
 *   fetchDealByEmail(email)         → { id, name, stage, full_data } | null
 *   extractDealFields(deal)         → DealFields
 *   listActivities(dealId)          → Activity[]
 *
 * Conforme spec seção 2.1: mapeamento por label e por ID.
 *
 * PRIORIDADE email/telefone:
 *   1. deal.contacts (fonte da verdade — sempre sobrescreve)
 *   2. custom fields (fallback — usado apenas se não vier no contato)
 */

import { rdGet, safeFetch, ENDPOINTS } from "./client.js";
import { RD_FIELDS_MAP, RD_FIELDS_BY_ID } from "./fieldMapping.js";

// =============================================================================
// EXTRAÇÃO DE CAMPOS
// =============================================================================

/**
 * Extrai campos normalizados de um objeto deal do RD Station.
 * Faz matching por label (case-insensitive) e fallback por ID.
 *
 * Prioridade para email/telefone:
 *   - Custom fields são processados primeiro (fallback).
 *   - O bloco de contato nativo sobrescreve ao final (fonte da verdade).
 *
 * @param {Object} deal – objeto deal da API do RD
 * @returns {Object} campos normalizados
 */
export function extractDealFields(deal) {
  if (!deal || typeof deal !== "object") return {};

  const result = {
    rd_deal_id:        deal.id || deal._id || null,
    nome_deal:         deal.name || "",
    rd_responsavel:    deal.user?.name || (typeof deal.user === "string" ? deal.user : null),
    rd_responsavel_id: deal.user?.id   || null,
  };

  // ── 1. Custom fields (fallback para email/telefone) ────────────
  const cf = deal.custom_fields || deal.deal_custom_fields || [];
  const fieldsArray = Array.isArray(cf)
    ? cf
    : Object.entries(cf).map(([k, v]) => ({ label: k, value: v }));

  for (const field of fieldsArray) {
    const label   = String(field?.custom_field?.label || field?.label || field?.key || "").toLowerCase().trim();
    const fieldId = String(field?.custom_field?.id || field?.custom_field_id || field?.id || "").trim();
    const value   = field?.value ?? field?.values?.[0] ?? field?.text ?? null;

    if (value === null || value === undefined || String(value).trim() === "") continue;

    let matched = false;

    // Prioridade 1: matching por ID (exato, à prova de falsos positivos)
    if (fieldId && RD_FIELDS_BY_ID[fieldId]) {
      const canonical = RD_FIELDS_BY_ID[fieldId];
      if (!result[canonical]) result[canonical] = value;
      matched = true;
    }

    // Prioridade 2: matching por label (fallback se ID não resolver)
    if (!matched && label) {
      for (const [canonical, aliases] of Object.entries(RD_FIELDS_MAP)) {
        if (aliases.some((alias) => label.includes(String(alias).toLowerCase()))) {
          if (!result[canonical]) result[canonical] = value;
          matched = true;
          break;
        }
      }
    }
  }

  // ── 2. Contato nativo (fonte da verdade — sobrescreve custom fields) ──
  const contact = Array.isArray(deal.contacts) ? deal.contacts[0] : deal.contact;
  if (contact) {
    if (contact.name) {
      result.rd_contact_name = contact.name;
    }

    if (contact.email) {
      result.rd_contact_email = contact.email;
      result.email            = contact.email; // sobrescreve qualquer custom field
    }

    const phones     = contact.phones || [];
    const firstPhone = phones[0]?.phone || null;
    if (firstPhone) {
      result.rd_contact_phone = firstPhone;
      result.phone            = firstPhone; // sobrescreve qualquer custom field
      result.telefone         = firstPhone; // sobrescreve qualquer custom field
    }
  }

  return result;
}

// =============================================================================
// BUSCA
// =============================================================================

/**
 * Busca um deal pelo ID direto na API do RD.
 *
 * @param {string} dealId
 * @returns {Promise<Object>} campos extraídos ou {}
 */
export async function fetchDeal(dealId) {
  if (!dealId) return {};

  try {
    const data = await rdGet(`/deals/${dealId}`);
    const deal = data?.deal || data;
    if (!deal) return {};
    return extractDealFields(deal);
  } catch (err) {
    console.warn(`[dealFetcher] fetchDeal ${dealId} falhou:`, err?.message);
    return {};
  }
}

/**
 * Busca um deal pelo email via endpoint Cloud Run.
 *
 * @param {string} email
 * @returns {Promise<Object|null>}
 */
export async function fetchDealByEmail(email) {
  if (!email || !String(email).includes("@")) return null;

  const url  = `${ENDPOINTS.BUSCAR_EMAIL}?email=${encodeURIComponent(email)}`;
  const data = await safeFetch(url, { method: "GET" });

  if (data?.id) {
    return {
      id:        data.id,
      name:      data.name,
      stage:     data.deal_stage?.name || data.stage || "Sem etapa",
      full_data: data,
    };
  }

  return null;
}

/**
 * Lista activities de um deal.
 *
 * @param {string} dealId
 * @returns {Promise<Array>}
 */
export async function listActivities(dealId) {
  if (!dealId) return [];
  const data = await rdGet("/activities", { deal_id: dealId });
  return data?.activities || [];
}

/**
 * Busca o deal completo + activities para gerar resumo de histórico.
 * Retorna metadados do deal e lista de atividades.
 *
 * @param {string} dealId
 * @returns {Promise<{ dealMeta: Object, activities: Array }>}
 */
export async function fetchDealWithHistory(dealId) {
  if (!dealId) return { dealMeta: {}, activities: [] };

  try {
    const [dealRaw, activitiesData] = await Promise.all([
      rdGet(`/deals/${dealId}`),
      rdGet("/activities", { deal_id: dealId }),
    ]);

    const deal       = dealRaw?.deal || dealRaw || {};
    const activities = activitiesData?.activities || [];

    const dealMeta = {
      nome_deal:     deal.name || "",
      deal_status:   deal.deal_status || deal.status || "",
      deal_stage:    deal.deal_stage?.name || "",
      created_at:    deal.created_at || "",
      last_activity: deal.last_activity_at || deal.updated_at || "",
      lost_reason:   deal.deal_lost_reason?.name || deal.win_loss_notes || "",
      responsavel:   deal.user?.name || "",
    };

    return { dealMeta, activities };
  } catch (err) {
    console.warn(`[dealFetcher] fetchDealWithHistory ${dealId} falhou:`, err?.message);
    return { dealMeta: {}, activities: [] };
  }
}