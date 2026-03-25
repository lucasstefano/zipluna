/**
 * adapters/rdstation/fieldMapping.js
 *
 * CAMPOS ATIVOS NO RD STATION (sincronizados com painel do cliente):
 *
 * TEXT fields:
 *   website, qual_o_desejo_do_cliente_crm_ou_site, quantidade_de_usuarios,
 *   possui_creci, fora_crm_e_ou_site_o_cliente_precisa_de (renomeado),
 *   dores_principais_o_que_fez_o_cliente_buscar_o_midas (renomeado),
 *   foi_indicacao, qual_sistema_voce_usa
 *
 * OPTION fields:
 *   crm_em_uso           [Kenlo | Vista Software | Jetimob | Arbo | Union Softwares |
 *                         Universal Software | Faisca | RD Station | HubSpot]
 *   imobiliaria_ou_corretor [Corretor | Imobiliária | Outros]
 *   possui_dominio       [Sim | Não]
 *   possui_logo_identidade_visual [Sim | Não]
 *   possui_crm           [Sim | Não]
 *   possui_site          [Sim | Não]
 *
 * FUNIL:  ENTRADA → RESGATE → RESGATE_LUNA → QUALIFICAÇÃO →
 *         APRESENTAÇÃO → NEGOCIAÇÃO → VENDIDO
 */

const env = process.env;

// =============================================================================
// IDs DOS CAMPOS PERSONALIZADOS (vindos do .env)
// =============================================================================

export const RD_CUSTOM_FIELD_IDS = Object.freeze({
  // Identificação / perfil
  imobiliaria_ou_corretor:                           env.RD_FIELD_IMOBILIARIA,
  tipo_de_cliente:                                   env.RD_FIELD_TIPO_CLIENTE,

  // Contato
  website:                                           env.RD_FIELD_WEBSITE,
  email:                                             env.RD_FIELD_EMAIL,
  phone:                                             env.RD_FIELD_PHONE,
  telefone:                                          env.RD_FIELD_TELEFONE,

  // Qualificação comercial
  qual_o_desejo_do_cliente_crm_ou_site:              env.RD_FIELD_DESEJO_CRM_SITE,
  quantidade_de_usuarios:                            env.RD_FIELD_QTD_USUARIOS,
  foi_indicacao:                                     env.RD_FIELD_FOI_INDICACAO,

  // Dores / contexto  (label real no RD: "dores_principais_o_que_fez_o_cliente_buscar_o_midas")
  dores_principais:                                  env.RD_FIELD_DORES_PRINCIPAIS,

  // CRM atual — dois campos:
  //   qual_sistema_voce_usa → text livre (qualquer resposta)
  //   crm_em_uso            → option (só se for da lista oficial)
  qual_sistema_voce_usa:                             env.RD_FIELD_QUAL_SISTEMA,
  crm_em_uso:                                        env.RD_FIELD_CRM_EM_USO,

  // Checklist de posses
  possui_creci:                                      env.RD_FIELD_POSSUI_CRECI,
  possui_dominio:                                    env.RD_FIELD_POSSUI_DOMINIO,
  possui_logo_identidade_visual:                     env.RD_FIELD_POSSUI_LOGO,   // NOVO
  possui_crm:                                        env.RD_FIELD_POSSUI_CRM,
  possui_site:                                       env.RD_FIELD_POSSUI_SITE,

  // Outros desejos  (label real: "fora_crm_e_ou_site_o_cliente_precisa_de")
  fora_crm_e_ou_site_o_cliente_precisa_de:           env.RD_FIELD_OUTRO_DESEJO,

  // Rastreamento de mídia
  campanha:                                          env.RD_FIELD_CAMPANHA,
  midia:                                             env.RD_FIELD_MIDIA,
  fonte:                                             env.RD_FIELD_FONTE,

  // Controle Luna
  motivo_do_resgate:                                 env.RD_FIELD_MOTIVO_RESGATE,
  luna_esta_cuidando_do_resgate:                     env.RD_FIELD_LUNA_CUIDANDO,
});

// =============================================================================
// OPÇÕES VÁLIDAS PARA CAMPOS OPTION
// Usadas em resolveCrmEmUso() e em decisionPrompt para validação.
// =============================================================================

export const CRM_EM_USO_OPTIONS = Object.freeze([
  "Kenlo",
  "Vista Software",
  "Jetimob",
  "Arbo",
  "Union Softwares",
  "Universal Software",
  "Faisca",
  "RD Station",
  "HubSpot",
]);

/**
 * Dado o texto livre do CRM informado pelo lead, retorna o valor exato da
 * lista de opções se houver correspondência (case-insensitive, partial match).
 * Retorna null se não bater com nenhuma opção — nesse caso só grava texto livre.
 *
 * @param {string} textoLivre
 * @returns {string|null}
 */
export function resolveCrmEmUso(textoLivre) {
  if (!textoLivre) return null;
  const lower = String(textoLivre).toLowerCase().trim();
  return CRM_EM_USO_OPTIONS.find((opt) =>
    lower.includes(opt.toLowerCase()) || opt.toLowerCase().includes(lower)
  ) ?? null;
}

/**
 * Normaliza campos de Sim/Não para o padrão exato do RD Station.
 * @param {string|boolean} valor - O valor enviado pelo LUNA
 * @param {boolean} aceitaEmAquisicao - Se o campo aceita a terceira opção
 * @returns {string|null} "Sim", "Não", "Em aquisição" ou null
 */
export function normalizeSimNao(valor, aceitaEmAquisicao = false) {
  if (valor === undefined || valor === null) return null;
  
  const str = String(valor).toLowerCase().trim();

  // Tratamento para "Sim"
  if (str === "sim" || str === "s" || str === "true" || str.includes("sim")) {
    return "Sim";
  }

  // Tratamento para "Não"
  if (str === "não" || str === "nao" || str === "n" || str === "false" || str.includes("não") || str.includes("nao")) {
    return "Não";
  }

  // Tratamento para "Em aquisição" (apenas Logo e Domínio)
  if (aceitaEmAquisicao && (str.includes("aquisição") || str.includes("aquisicao") || str.includes("comprando"))) {
    return "Em aquisição";
  }

  // Se o LUNA inventar algo bizarro (ex: "Não sei responder"), retorna nulo para proteger a API
  return null; 
}
// =============================================================================
// MAPA: chave canônica → ID do campo no RD  (usado em buildDealCustomFields)
// =============================================================================

export const AGENT_TO_RD_FIELD_MAP = Object.freeze({
  imobiliaria_ou_corretor:                  RD_CUSTOM_FIELD_IDS.imobiliaria_ou_corretor,
  dores_principais:                         RD_CUSTOM_FIELD_IDS.dores_principais,
  qual_sistema_voce_usa:                    RD_CUSTOM_FIELD_IDS.qual_sistema_voce_usa,
  crm_em_uso:                               RD_CUSTOM_FIELD_IDS.crm_em_uso,
  quantidade_de_usuarios:                   RD_CUSTOM_FIELD_IDS.quantidade_de_usuarios,
  website:                                  RD_CUSTOM_FIELD_IDS.website,
  foi_indicacao:                            RD_CUSTOM_FIELD_IDS.foi_indicacao,
  qual_o_desejo_do_cliente_crm_ou_site:     RD_CUSTOM_FIELD_IDS.qual_o_desejo_do_cliente_crm_ou_site,
  possui_creci:                             RD_CUSTOM_FIELD_IDS.possui_creci,
  possui_dominio:                           RD_CUSTOM_FIELD_IDS.possui_dominio,
  possui_logo_identidade_visual:            RD_CUSTOM_FIELD_IDS.possui_logo_identidade_visual,
  possui_crm:                               RD_CUSTOM_FIELD_IDS.possui_crm,
  possui_site:                              RD_CUSTOM_FIELD_IDS.possui_site,
  fora_crm_e_ou_site_o_cliente_precisa_de:  RD_CUSTOM_FIELD_IDS.fora_crm_e_ou_site_o_cliente_precisa_de,
});

// =============================================================================
// RD_FIELDS_MAP: matching por label ao ler deals do RD (dealFetcher)
// Cada entrada lista todos os aliases possíveis para a chave canônica.
// =============================================================================

export const RD_FIELDS_MAP = Object.freeze({
  imobiliaria_ou_corretor: [
    "imobiliaria_ou_corretor", "tipo_lead", "tipo de lead", "tipo",
    "imobiliária ou corretor", "imobiliária ou corretor?",
  ],
  dores_principais: [
    "dores_principais",
    // label real no RD:
    "dores_principais_o_que_fez_o_cliente_buscar_o_midas",
    "dores principais (o que fez o cliente buscar o midas)",
    // aliases legados / curtos:
    "cenario_principal", "cenário principal", "cenario", "dor", "dores principais",
  ],
  timeline: [
    "timeline", "prazo", "prazo_implantacao", "previsão", "previsao",
  ],
  qual_sistema_voce_usa: [
    "qual_sistema_voce_usa", "crm_atual", "crm", "sistema_atual",
    "crm_concorrente", "sistema atual", "qual sistema você usa?", "crm em uso",
  ],
  crm_em_uso: [
    "crm_em_uso", "crm em uso",
  ],
  quantidade_de_usuarios: [
    "quantidade_de_usuarios", "qtd_usuarios", "usuarios",
    "quantidade_usuarios", "qtd usuarios", "quantidade de usuários",
  ],
  website: [
    "website", "site", "site_url", "url_site", "url do site",
  ],
  foi_indicacao: [
    "foi_indicacao", "foi_indicado", "foi indicação", "foi indicação?",
  ],
  possui_creci: [
    "possui_creci", "possui creci", "possui creci?",
  ],
  possui_dominio: [
    "possui_dominio", "possui domínio", "possui dominio", "possui domínio?",
  ],
  possui_logo_identidade_visual: [
    "possui_logo_identidade_visual", "possui logo", "possui identidade visual",
    "possui logo identidade visual", "possui logo/identidade visual",
    "possui logo ou identidade visual",
  ],
  possui_crm: [
    "possui_crm", "possui crm", "possui crm?",
  ],
  possui_site: [
    "possui_site", "possui site", "possui site?",
  ],
  qual_o_desejo_do_cliente_crm_ou_site: [
    "qual_o_desejo_do_cliente_crm_ou_site", "desejo_cliente", "desejo do cliente",
    "crm ou site", "qual o desejo do cliente (crm ou site)?",
  ],
  fora_crm_e_ou_site_o_cliente_precisa_de: [
    // label real no RD (novo nome):
    "fora_crm_e_ou_site_o_cliente_precisa_de",
    "fora crm e/ou site, o cliente precisa de",
    // aliases legados para compatibilidade com deals antigos:
    "fora_crm_e_ou_site_o_cliente_tem_outro_desejo",
    "outro_desejo", "outro desejo", "fora crm",
    "fora crm e/ou site, o cliente tem outro desejo?",
  ],
});

// =============================================================================
// RD_FIELDS_BY_ID: matching por ID ao ler deals do RD (dealFetcher)
// =============================================================================

export const RD_FIELDS_BY_ID = Object.freeze({
  [RD_CUSTOM_FIELD_IDS.imobiliaria_ou_corretor]:              "imobiliaria_ou_corretor",
  [RD_CUSTOM_FIELD_IDS.tipo_de_cliente]:                      "imobiliaria_ou_corretor",
  [RD_CUSTOM_FIELD_IDS.email]:                                "email",
  [RD_CUSTOM_FIELD_IDS.phone]:                                "phone",
  [RD_CUSTOM_FIELD_IDS.telefone]:                             "telefone",
  [RD_CUSTOM_FIELD_IDS.campanha]:                             "campanha",
  [RD_CUSTOM_FIELD_IDS.midia]:                                "midia",
  [RD_CUSTOM_FIELD_IDS.fonte]:                                "fonte",
  [RD_CUSTOM_FIELD_IDS.website]:                              "website",
  [RD_CUSTOM_FIELD_IDS.qual_sistema_voce_usa]:                "qual_sistema_voce_usa",
  // crm_em_uso lido do RD → popula qual_sistema_voce_usa (texto livre) E crm_em_uso (option)
  [RD_CUSTOM_FIELD_IDS.crm_em_uso]:                           "crm_em_uso",
  [RD_CUSTOM_FIELD_IDS.quantidade_de_usuarios]:               "quantidade_de_usuarios",
  [RD_CUSTOM_FIELD_IDS.foi_indicacao]:                        "foi_indicacao",
  [RD_CUSTOM_FIELD_IDS.qual_o_desejo_do_cliente_crm_ou_site]: "qual_o_desejo_do_cliente_crm_ou_site",
  [RD_CUSTOM_FIELD_IDS.possui_creci]:                         "possui_creci",
  [RD_CUSTOM_FIELD_IDS.possui_dominio]:                       "possui_dominio",
  [RD_CUSTOM_FIELD_IDS.possui_logo_identidade_visual]:        "possui_logo_identidade_visual",
  [RD_CUSTOM_FIELD_IDS.possui_crm]:                           "possui_crm",
  [RD_CUSTOM_FIELD_IDS.possui_site]:                          "possui_site",
  [RD_CUSTOM_FIELD_IDS.fora_crm_e_ou_site_o_cliente_precisa_de]: "fora_crm_e_ou_site_o_cliente_precisa_de",
  [RD_CUSTOM_FIELD_IDS.dores_principais]:                     "dores_principais",
  [RD_CUSTOM_FIELD_IDS.motivo_do_resgate]:                    "motivo_resgate",
  [RD_CUSTOM_FIELD_IDS.luna_esta_cuidando_do_resgate]:        "luna_esta_cuidando_do_resgate",
});

// =============================================================================
// ETAPAS DO FUNIL
// =============================================================================

export const ETAPA_IDS = Object.freeze({
  ENTRADA:       env.RD_ETAPA_ENTRADA,
  RESGATE:       env.RD_ETAPA_RESGATE,
  RESGATE_LUNA:  env.RD_ETAPA_RESGATE_LUNA,
  QUALIFICACAO:  env.RD_ETAPA_QUALIFICACAO,
  APRESENTACAO:  env.RD_ETAPA_APRESENTACAO,
  NEGOCIACAO:    env.RD_ETAPA_NEGOCIACAO,
  VENDIDO:       env.RD_ETAPA_VENDIDO,
  SUCESSO:       env.RD_ETAPA_QUALIFICACAO,
});

// =============================================================================
// MOTIVOS DE PERDA
// =============================================================================

export const MOTIVOS_PERDA = Object.freeze({
  CONTATO_INVALIDO:                         env.RD_MOTIVO_CONTATO_INVALIDO,
  DESISTIU_DO_PROJETO:                      env.RD_MOTIVO_DESISTIU,
  FALTA_DE_VERSAO_DE_TESTES:                env.RD_MOTIVO_FALTA_TESTE,
  LEAD_DUPLICADO:                           env.RD_MOTIVO_DUPLICADO,
  LEAD_NUNCA_RESPONDEU:                     env.RD_MOTIVO_NUNCA_RESPONDEU,
  LEAD_NAO_QUALIFICADO:                     env.RD_MOTIVO_NAO_QUALIFICADO,
  LEAD_PAROU_DE_RESPONDER:                  env.RD_MOTIVO_PAROU_RESPONDER,
  OPTOU_PELA_CONCORRENCIA:                  env.RD_MOTIVO_CONCORRENCIA,
  OPTOU_PELA_CONCORRENCIA_FALTA_DE_FUNCAO:  env.RD_MOTIVO_FALTA_FUNCAO,
  OPTOU_PELA_CONCORRENCIA_INTEGRACAO:       env.RD_MOTIVO_INTEGRACAO,
  OPTOU_PELA_CONCORRENCIA_PRECO:            env.RD_MOTIVO_CONCORRENCIA_PRECO,
  OUTROS:                                   env.RD_MOTIVO_OUTROS,
  OPTOU_USABILIDADE:                        env.RD_OPTOU_USABILIDADE,
  DEMORA_ATENDIMENTO:                       env.RD_MOTIVO_DEMORA_ATENDIMENTO,
  CLIENTE_OPTOU_POR_NAO_REALIZAR_O_PROJETO: env.RD_MOTIVO_DESISTIU,
  PRECO:                                    env.RD_MOTIVO_CONCORRENCIA_PRECO,
});

export const LABELS_PERDA_DEFAULT = Object.freeze({
  1: "Desistiu do projeto",
  2: "Preço",
  3: "Falta de funcionalidade",
  4: "Falta de integração",
  5: "Usabilidade do sistema",
  6: "Demora no atendimento",
  7: "Outros",
});

export const LABELS_PERDA_TP4 = LABELS_PERDA_DEFAULT;

// =============================================================================
// buildDealCustomFields — monta o array de custom_fields para o RD Station
//
// Regra crm_em_uso:
//   - qual_sistema_voce_usa → sempre grava (texto livre)
//   - crm_em_uso            → só grava se o valor bater com CRM_EM_USO_OPTIONS
// =============================================================================

export function buildDealCustomFields(leadData = {}) {
  const fields = [];

  const add = (id, value) => {
    if (id && value !== null && value !== undefined && String(value).trim() !== "") {
      fields.push({ custom_field_id: id, value: String(value) });
    }
  };

  // Campos diretos
  add(RD_CUSTOM_FIELD_IDS.imobiliaria_ou_corretor,                  leadData.imobiliaria_ou_corretor);
  add(RD_CUSTOM_FIELD_IDS.dores_principais,                         leadData.dores_principais);
  add(RD_CUSTOM_FIELD_IDS.qual_sistema_voce_usa,                    leadData.qual_sistema_voce_usa);
  add(RD_CUSTOM_FIELD_IDS.quantidade_de_usuarios,                   leadData.quantidade_de_usuarios);
  add(RD_CUSTOM_FIELD_IDS.website,
    typeof leadData.website === "string" ? leadData.website : leadData.website?.url);
  add(RD_CUSTOM_FIELD_IDS.foi_indicacao,                            leadData.foi_indicacao);
  add(RD_CUSTOM_FIELD_IDS.qual_o_desejo_do_cliente_crm_ou_site,     leadData.qual_o_desejo_do_cliente_crm_ou_site);
  add(RD_CUSTOM_FIELD_IDS.possui_creci,                             leadData.possui_creci);
  add(RD_CUSTOM_FIELD_IDS.possui_dominio,                           leadData.possui_dominio);
  add(RD_CUSTOM_FIELD_IDS.possui_logo_identidade_visual,            leadData.possui_logo_identidade_visual);
  add(RD_CUSTOM_FIELD_IDS.possui_crm,                               leadData.possui_crm);
  add(RD_CUSTOM_FIELD_IDS.possui_site,                              leadData.possui_site);
  add(RD_CUSTOM_FIELD_IDS.fora_crm_e_ou_site_o_cliente_precisa_de,  leadData.fora_crm_e_ou_site_o_cliente_precisa_de);

  // crm_em_uso: grava apenas se for da lista oficial
  const crmOption = leadData.crm_em_uso
    ?? resolveCrmEmUso(leadData.qual_sistema_voce_usa);
  add(RD_CUSTOM_FIELD_IDS.crm_em_uso, crmOption);

  return fields;
}