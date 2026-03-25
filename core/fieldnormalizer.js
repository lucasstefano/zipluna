/**
 * core/fieldNormalizer.js
 */

/**
 * Aliases de conversão: nome curto do Decision → nome canônico do RD Station.
 * Após a conversão, a chave antiga é removida do objeto.
 *
 * Ordem importa: aliases mais específicos primeiro para evitar conflitos.
 * onlyIfMissing: só escreve no destino se ele ainda não existir.
 */
const FIELD_ALIASES = [
  // ── timeline (só Firestore/anotação — nome mantido) ───────────
  { from: "prazo",               to: "timeline" },
  { from: "prazo_implantacao",   to: "timeline" },
  { from: "when",                to: "timeline" },
  { from: "quando",              to: "timeline" },

  // ── dores_principais ──────────────────────────────────────────
  // cenario_principal e dor são aliases do Decision → dores_principais (RD)
  { from: "cenario_principal",   to: "dores_principais",                              onlyIfMissing: true },
  { from: "dor",                 to: "dores_principais",                              onlyIfMissing: true },
  { from: "desafio",             to: "dores_principais",                              onlyIfMissing: true },

  // ── quantidade_de_usuarios ────────────────────────────────────
  { from: "qtd_usuarios",        to: "quantidade_de_usuarios" },
  { from: "usuarios",            to: "quantidade_de_usuarios",                        onlyIfMissing: true },
  { from: "quantidade_usuarios", to: "quantidade_de_usuarios",                        onlyIfMissing: true },

  // ── qual_sistema_voce_usa ─────────────────────────────────────
  { from: "crm_atual",           to: "qual_sistema_voce_usa" },
  { from: "crm",                 to: "qual_sistema_voce_usa",                         onlyIfMissing: true },
  { from: "sistema_atual",       to: "qual_sistema_voce_usa",                         onlyIfMissing: true },

  // ── imobiliaria_ou_corretor ───────────────────────────────────
  { from: "tipo_lead",           to: "imobiliaria_ou_corretor" },

  // ── website ───────────────────────────────────────────────────
  { from: "site",                to: "website" },
  { from: "site_url",            to: "website",                                       onlyIfMissing: true },

  // ── foi_indicacao ─────────────────────────────────────────────
  { from: "foi_indicado",        to: "foi_indicacao" },

  // ── qual_o_desejo_do_cliente_crm_ou_site ──────────────────────
  { from: "desejo_cliente",      to: "qual_o_desejo_do_cliente_crm_ou_site" },

  // ── fora_crm_e_ou_site_o_cliente_tem_outro_desejo ─────────────
  { from: "outro_desejo",        to: "fora_crm_e_ou_site_o_cliente_tem_outro_desejo" },
];

/**
 * Normaliza os campos extraídos aplicando aliases.
 *
 * @param {Object} raw — dados_extraidos do Decision
 * @returns {Object} — dados com campos canônicos
 */
export function normalizeExtracted(raw = {}) {
  const d = { ...raw };
  for (const alias of FIELD_ALIASES) {
    if (d[alias.from] !== undefined) {
      if (!alias.onlyIfMissing || d[alias.to] === undefined || d[alias.to] === null) {
        d[alias.to] = d[alias.from];
      }
      // Remove o alias antigo para não poluir o objeto
      delete d[alias.from];
    }
  }
  return d;
}