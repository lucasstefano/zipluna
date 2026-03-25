/**
 * core/dataMerger.js
 *
 * Aplica dados_extraidos (vindos do Decision + normalizer) sobre dadosConversa.
 * Todos os nomes de campos seguem o padrão canônico do RD Station.
 */

import { resolveCrmEmUso } from "../adapters/rdstation/fieldMapping.js";

export function mergeExtracted(dadosConversa = {}, dadosExtraidos = {}, telefone, emailFallback) {
  const result = { ...dadosConversa };

  result.dados_contato = { ...(result.dados_contato || {}) };

  if (telefone) {
    result.dados_contato.telefone = telefone;
  }

  if (!dadosExtraidos) return result;

  const de = dadosExtraidos;
  const deContato = de.dados_contato || {};

  // ── Contato ───────────────────────────────────────────────────
  if (deContato.nome && String(deContato.nome).trim()) {
    result.dados_contato.nome = String(deContato.nome).trim();
  }
  if (deContato.email && String(deContato.email).trim()) {
    result.dados_contato.email = String(deContato.email).trim();
  } else if (emailFallback && !result.dados_contato.email) {
    result.dados_contato.email = emailFallback;
  }
  if (deContato.telefone && !result.dados_contato.telefone) {
    result.dados_contato.telefone = String(deContato.telefone).trim();
  }

  // ── Qualificação — nomes canônicos alinhados ao RD ────────────

  if (de.dores_principais)
    result.dores_principais = de.dores_principais;

  if (de.imobiliaria_ou_corretor)
    result.imobiliaria_ou_corretor = de.imobiliaria_ou_corretor;

  if (de.quantidade_de_usuarios)
    result.quantidade_de_usuarios = de.quantidade_de_usuarios;

  if (de.timeline)
    result.timeline = de.timeline;

  if (de.qual_sistema_voce_usa) {
    result.qual_sistema_voce_usa = de.qual_sistema_voce_usa;
    // Deriva crm_em_uso automaticamente se bater com a lista oficial
    const option = resolveCrmEmUso(de.qual_sistema_voce_usa);
    if (option) result.crm_em_uso = option;
  }

  // crm_em_uso pode vir explícito do Decision (campo option direto)
  if (de.crm_em_uso)
    result.crm_em_uso = de.crm_em_uso;

  if (de.website)
    result.website = de.website;

  if (de.foi_indicacao)
    result.foi_indicacao = de.foi_indicacao;

  if (de.possui_creci)
    result.possui_creci = de.possui_creci;

  if (de.possui_dominio)
    result.possui_dominio = de.possui_dominio;

  if (de.possui_logo_identidade_visual)
    result.possui_logo_identidade_visual = de.possui_logo_identidade_visual;

  if (de.possui_crm)
    result.possui_crm = de.possui_crm;

  if (de.possui_site)
    result.possui_site = de.possui_site;

  if (de.qual_o_desejo_do_cliente_crm_ou_site)
    result.qual_o_desejo_do_cliente_crm_ou_site = de.qual_o_desejo_do_cliente_crm_ou_site;

  if (de.fora_crm_e_ou_site_o_cliente_precisa_de)
    result.fora_crm_e_ou_site_o_cliente_precisa_de = de.fora_crm_e_ou_site_o_cliente_precisa_de;

  return result;
}