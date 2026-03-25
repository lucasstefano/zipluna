/**
 * core/types.js
 *
 * Contratos de tipo entre camadas (via JSDoc).
 * Não tem runtime code — apenas definições.
 * Todos os módulos podem importar para referência em JSDoc.
 */

/**
 * @typedef {Object} DadosContato
 * @property {string|null} nome
 * @property {string|null} telefone
 * @property {string|null} email
 */

/**
 * @typedef {Object} DadosQualificacao
 * @property {string|null} cenario_principal
 * @property {string|null} dor
 * @property {string|null} tipo_lead
 * @property {number|null} qtd_usuarios
 * @property {string|null} timeline
 * @property {string|null} crm_atual
 * @property {string|Object|null} site
 * @property {string|null} desejo_cliente
 * @property {string|null} foi_indicado
 * @property {string|null} possui_creci
 * @property {string|null} possui_dominio
 * @property {string|null} outro_desejo
 */

/**
 * @typedef {Object} DadosConversa
 * @property {DadosContato} [dados_contato]
 * @property {string|null} [cenario_principal]
 * @property {string|null} [dor]
 * @property {string|null} [tipo_lead]
 * @property {number|null} [qtd_usuarios]
 * @property {string|null} [timeline]
 * @property {string|null} [crm_atual]
 * @property {string|Object|null} [site]
 */

/**
 * @typedef {Object} SessionState
 * @property {string}  current_stage
 * @property {string}  agent_mode
 * @property {number}  turn_count
 * @property {number}  strikes_count
 * @property {number}  resgate_duvidas_turns
 * @property {string}  resgate_deal_id
 * @property {number}  resgate_tp
 * @property {boolean} resgate_enriched
 * @property {number}  motivo_resgate
 * @property {boolean} aguardando_motivo_perda
 * @property {Object}  dados_rd
 * @property {Object}  dados_conversa
 * @property {Object}  dados_contato
 * @property {string}  lead_id
 * @property {string}  session_status
 */

/**
 * @typedef {Object} DecisionSignals
 * @property {boolean} PRICE_SIGNAL
 * @property {boolean} PRODUCT_SIGNAL
 * @property {boolean} DEMO_SIGNAL
 * @property {boolean} TRIAL_SIGNAL
 * @property {boolean} HANDOFF_SIGNAL
 * @property {boolean} DATA_RESISTANCE_SIGNAL
 * @property {boolean} SITE_MODELS_SIGNAL
 * @property {boolean} RESGATE_NO_INTEREST_SIGNAL
 * @property {boolean} RESGATE_CONFIRMED_FORWARD_SIGNAL
 * @property {boolean} RESGATE_HAS_DOUBTS_SIGNAL
 * @property {boolean} RESGATE_INTEREST_CONFIRMED_SIGNAL
 * @property {boolean} MOTIVO_PERDA_RECEIVED
 */

/**
 * @typedef {Object} Decision
 * @property {string}          intent
 * @property {string}          route_tag
 * @property {string}          scope
 * @property {Array}           plano_rag
 * @property {{ add: boolean, reason: string|null }} strike
 * @property {boolean}         agreed_to_forward
 * @property {boolean}         no_interest
 * @property {number|null}     resgate_duvidas_turn
 * @property {Object}          dados_extraidos
 * @property {DecisionSignals} signals
 */

/**
 * @typedef {Object} ResgateContext
 * @property {number}      tp_atual
 * @property {string|null} dealId
 * @property {string}      nome
 * @property {string|null} rd_responsavel
 * @property {string|null} cenario_principal
 * @property {string|null} crm_atual
 * @property {string|null} tipo_lead
 * @property {string|null} timeline
 * @property {string|null} foi_indicado
 * @property {string|null} desejo_cliente
 * @property {string|null} possui_creci
 * @property {string|null} possui_dominio
 * @property {string|null} outro_desejo
 */

/**
 * @typedef {Object} ResgateEnrichResult
 * @property {boolean}     isResgate
 * @property {string|null} dealId
 * @property {number|null} tp
 * @property {string}      [nome]
 * @property {Object}      [rdData]
 * @property {boolean}     [fromCache]
 */

/**
 * @typedef {Object} OrchestratorResult
 * @property {string}   userId
 * @property {string[]} reply
 * @property {boolean}  handoff
 * @property {string}   stage
 * @property {boolean}  noReturn
 * @property {number}   motivo_resgate
 */

/**
 * @typedef {Object} Message
 * @property {string} role  — "user" | "model"
 * @property {string} text
 */

export {};