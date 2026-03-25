// =============================================================================
// DEFINIÇÃO DE TODAS AS FERRAMENTAS DE ROTEAMENTO
// =============================================================================

export const ROUTING_TOOLS = Object.freeze({

  // ── ABERTURA → APROFUNDAMENTO ─────────────────────────────────
  go_aprofundamento: {
    name: "go_aprofundamento",
    description:
      "Chame quando o lead confirmou que a dor persiste, trouxe um novo problema " +
      "ou demonstrou que está genuinamente presente e interessado na conversa. " +
      "NÃO chame se o lead foi vago, ignorou a pergunta ou sinalizou desinteresse.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── APROFUNDAMENTO → QUALIFICACAO ─────────────────────────────
  go_qualificacao: {
    name: "go_qualificacao",
    description:
      "Chame quando o lead aceitou responder perguntas de qualificação, " +
      "ou quando voltou com interesse mas ainda há [CAMPOS_FALTANTES] a coletar. " +
      "NÃO chame por aceitação implícita ou menção genérica a perguntas.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── APROFUNDAMENTO ou QUALIFICACAO → EXPLORACAO ───────────────
  go_exploracao: {
    name: "go_exploracao",
    description:
      "Chame quando o lead escolheu tirar dúvidas técnicas como resposta direta " +
      "à sua pergunta-direção, ou quando recusou qualificação mas quer entender o produto. " +
      "Perguntas espontâneas fora da pergunta-direção NÃO acionam esta função — " +
      "responda inline e permaneça no estágio atual.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── QUALIFICACAO ou EXPLORACAO → FINALIZACAO ──────────────────
  go_finalizacao: {
    name: "go_finalizacao",
    description:
      "Chame quando o lead aceitou ser conectado ao consultor ou especialista humano, " +
      "seja após a pergunta-direção, no fim da qualificação, no aprofundamento, " +
      "ou pedindo diretamente a qualquer momento.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── QUALQUER ESTÁGIO ATIVO → OBJECAO ──────────────────────────
  go_objecao: {
    name: "go_objecao",
    description:
      "Chame quando o lead demonstrou desinteresse leve, falta de tempo ou esfriou " +
      "SEM dar um prazo concreto ('tá corrido', 'agora não', 'falo depois', 'não tenho tempo', " +
      "'tudo bem por aqui', 'não preciso de nada'). " +
      "NÃO use se o lead deu uma data ou prazo explícito — use go_finalizacao_snooze. " +
      "NÃO use se o lead recusou de forma dura e definitiva — use go_motivo_desistencia.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── OBJECAO → FINALIZACAO_SNOOZE ──────────────────────────────
  go_finalizacao_snooze: {
    name: "go_finalizacao_snooze",
    description:
      "Chame quando o lead concordou em ser contatado no futuro E deu um prazo " +
      "EXPLÍCITO ('me chama semana que vem', 'em março', '3 meses', 'no trimestre', etc.).",
    parameters: {
      type: "object",
      properties: {
        snooze_minutos: {
          type: "number",
          description:
            "Prazo em minutos. Referências: amanhã=1440, semana=10080, " +
            "15 dias=21600, mês=43200, 2 meses=86400, trimestre=129600, " +
            "semestre=259200, ano=525600.",
        },
      },
      required: ["snooze_minutos"],
    },
  },

  // ── QUALQUER ESTÁGIO → MOTIVO_DESISTENCIA ─────────────────────
  go_motivo_desistencia: {
    name: "go_motivo_desistencia",
    description:
      "Chame quando o lead deixou claro que NÃO quer continuar E não quer " +
      "ser contactado no futuro. Use também quando o lead, mesmo no OBJECAO, " +
      "recusou qualquer proposta de retorno. " +
      "Use também quando o lead foi ofensivo ou agressivo.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── MOTIVO_DESISTENCIA → ENCERRADO ────────────────────────────
  go_encerrado: {
    name: "go_encerrado",
    description:
      "Chame APENAS a partir do estágio MOTIVO_DESISTENCIA, " +
      "depois que o lead informou ou recusou informar o motivo da desistência.",
    parameters: {
      type: "object",
      properties: {
        motivo_recebido: {
          type: "boolean",
          description: "true se o lead forneceu o motivo; false se recusou.",
        },
      },
      required: ["motivo_recebido"],
    },
  },

  // ── ROTAS GLOBAIS DE APOIO (NON_SALES, SUPPORT, STANDBY) ──────

  go_non_sales: {
    name: "go_non_sales",
    description:
      "Chame quando identificar claramente que o lead NÃO tem o perfil para o Midas CRM " +
      "(ex: atua em outro mercado que não o imobiliário, busca vender roupas, comida, etc).",
    parameters: { type: "object", properties: {}, required: [] },
  },

  go_support: {
    name: "go_support",
    description:
      "Chame APENAS quando o lead já for um cliente ativo do Midas e estiver solicitando " +
      "ajuda técnica, relatando erros no sistema, pedindo boletos ou ajuda financeira/operacional.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  go_standby: {
    name: "go_standby",
    description:
      "Chame quando a mensagem do lead for completamente ambígua, ininteligível ou " +
      "quando faltar muito contexto para continuar a conversa, exigindo um pedido de esclarecimento.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── Cluster POS ──────────────────────────────────────────────

  // ── POS_FINALIZACAO → POS_RETORNO_FRIO ───────────────────────
  go_pos_retorno_frio: {
    name: "go_pos_retorno_frio",
    description:
      "Chame quando o lead voltou após encerramento ou desistência e a abordagem " +
      "deve ser de recomeço delicado, sem mencionar o histórico negativo. " +
      "Use quando desfecho_anterior.tipo for 'desistencia' ou 'snooze_longo_perda'.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── POS_FINALIZACAO → POS_SNOOZE_ATIVO ───────────────────────
  go_pos_snooze_ativo: {
    name: "go_pos_snooze_ativo",
    description:
      "Chame quando o lead voltou espontaneamente e havia um snooze ativo " +
      "(voltou antes do prazo combinado). " +
      "Use quando desfecho_anterior.tipo for 'snooze_reagendado'.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── POS_FINALIZACAO → POS_POS_VENDA ──────────────────────────
  go_pos_pos_venda: {
    name: "go_pos_pos_venda",
    description:
      "Chame quando o lead já foi finalizado com sucesso (consultor acionado) e " +
      "voltou com cobrança do consultor, dúvida técnica ou pedido de suporte. " +
      "Use quando desfecho_anterior.tipo for 'sucesso'.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── POS_SNOOZE_ATIVO / POS_RETORNO_FRIO → POS_REQUALIFICACAO ─
  go_pos_requalificacao: {
    name: "go_pos_requalificacao",
    description:
      "Chame quando o lead voltou com interesse real MAS ainda há [CAMPOS_FALTANTES] " +
      "a coletar antes de apresentar valor ou encaminhar ao consultor. " +
      "NÃO chame se os dados já estão completos — use go_pos_reentrada.",
    parameters: { type: "object", properties: {}, required: [] },
  },

  // ── POS_SNOOZE_ATIVO / POS_RETORNO_FRIO → POS_REENTRADA ──────
  go_pos_reentrada: {
    name: "go_pos_reentrada",
    description:
      "Chame quando o lead voltou com interesse real E já existe qualificação " +
      "suficiente em [DADOS_RD] ou [DADOS_CONVERSA] para avançar sem requalificar. " +
      "NÃO chame se ainda há [CAMPOS_FALTANTES] — use go_pos_requalificacao.",
    parameters: { type: "object", properties: {}, required: [] },
  },

});

// =============================================================================
// FERRAMENTAS DISPONÍVEIS POR ESTÁGIO
// =============================================================================

export function getRoutingToolsForStage(stage) {
  // Ferramentas globais disponíveis independente da etapa da negociação
  const alwaysActive = [
    ROUTING_TOOLS.go_objecao,
    ROUTING_TOOLS.go_motivo_desistencia,
    ROUTING_TOOLS.go_non_sales,
    ROUTING_TOOLS.go_support,
    ROUTING_TOOLS.go_standby,
  ];

  const byStage = {

    ABERTURA: [
      ROUTING_TOOLS.go_aprofundamento,
      ...alwaysActive,
    ],

    APROFUNDAMENTO: [
      ROUTING_TOOLS.go_qualificacao,
      ROUTING_TOOLS.go_exploracao,
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    QUALIFICACAO: [
      ROUTING_TOOLS.go_exploracao,
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    EXPLORACAO: [
      ROUTING_TOOLS.go_qualificacao,
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    OBJECAO: [
      ROUTING_TOOLS.go_finalizacao,        // aceita consultor (com gate de qualificação no calculator)
      ROUTING_TOOLS.go_finalizacao_snooze,
      ROUTING_TOOLS.go_qualificacao,       // rota direta para qualificar antes de finalizar
      ROUTING_TOOLS.go_aprofundamento,
      ROUTING_TOOLS.go_exploracao,
      ...alwaysActive,
    ],

    MOTIVO_DESISTENCIA: [
      ROUTING_TOOLS.go_encerrado,
    ],

    // ── Cluster POS ──────────────────────────────────────────────

    POS_FINALIZACAO: [
      ROUTING_TOOLS.go_pos_retorno_frio,
      ROUTING_TOOLS.go_pos_snooze_ativo,
      ROUTING_TOOLS.go_pos_pos_venda,
      ROUTING_TOOLS.go_pos_reentrada,
      ROUTING_TOOLS.go_pos_requalificacao,
      ...alwaysActive,
    ],

    POS_SNOOZE_ATIVO: [
      ROUTING_TOOLS.go_pos_reentrada,
      ROUTING_TOOLS.go_pos_requalificacao,
      ...alwaysActive,
    ],

    POS_RETORNO_FRIO: [
      ROUTING_TOOLS.go_pos_reentrada,
      ROUTING_TOOLS.go_pos_requalificacao,
      ...alwaysActive,
    ],

    POS_REQUALIFICACAO: [
      ROUTING_TOOLS.go_pos_reentrada,
      ROUTING_TOOLS.go_exploracao,
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    POS_REENTRADA: [
      ROUTING_TOOLS.go_aprofundamento,
      ROUTING_TOOLS.go_exploracao,
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    POS_POS_VENDA: [
      ROUTING_TOOLS.go_finalizacao,
      ...alwaysActive,
    ],

    POS_ECO: [],
  };

  // Garante que não retorne arrays nulos nem com undefined (caso alguma ref esteja errada)
  return (byStage[stage] || []).filter(Boolean);
}

// =============================================================================
// INSTRUÇÕES DE ROTEAMENTO INJETADAS NO SYSTEM PROMPT
// =============================================================================

export function buildRoutingInstructions(stage = "ABERTURA", camposFaltantes = []) {
  const rulesMap = {

    ABERTURA: `
ROTAS DISPONÍVEIS — acione só quando o sinal for inequívoco:
→ Recusa agressiva  → go_motivo_desistencia
→ Não quer continuar contato/falta de interesse → go_motivo_desistencia
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    APROFUNDAMENTO: `
ROTAS DISPONÍVEIS — acione só quando o sinal for inequívoco:
→ Recusa dura / não quer nenhum contato → go_motivo_desistencia
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    QUALIFICACAO: `
ROTAS DISPONÍVEIS — acione só quando o sinal for inequívoco:
→ Recusa dura → go_motivo_desistencia
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    EXPLORACAO: `
ROTAS DISPONÍVEIS — acione só quando o sinal for inequívoco:
→ Recusa dura → go_motivo_desistencia
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    OBJECAO: `
ROTAS DISPONÍVEIS — acione só quando o sinal for inequívoco:
→ Lead aceitou consultor E [CAMPOS_FALTANTES] está vazio → go_finalizacao
→ Lead aceitou consultor E [CAMPOS_FALTANTES] tem itens → go_qualificacao (o sistema redireciona)
→ Lead aceitou contato futuro E deu prazo explícito → go_finalizacao_snooze (informe snooze_minutos)
→ Recusa qualquer retorno futuro → go_motivo_desistencia
`.trim(),

    MOTIVO_DESISTENCIA: `
ROTA OBRIGATÓRIA — acione após a resposta do lead:
→ Lead deu ou recusou dar o motivo → go_encerrado
`.trim(),

    // ── Cluster POS ──────────────────────────────────────────────

    POS_FINALIZACAO: `
ROTAS DISPONÍVEIS — avalie o [DESFECHO_ANTERIOR] antes de rotear:
→ Mensagem de cortesia ("ok", "valeu", 👍) → não rotear (sistema detecta ECO_SIGNAL)
→ Cobrança do consultor → go_pos_pos_venda
→ Voltou com interesse + desfecho "snooze_reagendado" → go_pos_snooze_ativo
→ Voltou com interesse + desfecho "desistencia" → go_pos_retorno_frio
→ Voltou com interesse + desfecho "sucesso" → go_pos_pos_venda
→ Interesse real + dados completos → go_pos_reentrada
→ Interesse real + dados faltantes → go_pos_requalificacao
→ Desinteresse → go_objecao
→ Recusa dura → go_motivo_desistencia
`.trim(),

    POS_SNOOZE_ATIVO: `
ROTAS DISPONÍVEIS:
→ Momento ainda não chegou → go_objecao
→ Quer avançar + dados completos ([CAMPOS_FALTANTES] vazio) → go_pos_reentrada
→ Quer avançar + dados faltantes → go_pos_requalificacao
→ Recusa dura → go_motivo_desistencia
`.trim(),

    POS_RETORNO_FRIO: `
ROTAS DISPONÍVEIS:
→ Trouxe interesse + dados completos → go_pos_reentrada
→ Trouxe interesse + dados faltantes → go_pos_requalificacao
→ Sem interesse → go_objecao
→ Recusa dura → go_motivo_desistencia
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    POS_REQUALIFICACAO: `
ROTAS DISPONÍVEIS:
→ [CAMPOS_FALTANTES] ficou vazio após resposta → go_pos_reentrada
→ Lead escolheu tirar dúvidas → go_exploracao
→ Lead aceitou consultor → go_finalizacao
→ Esfriou → go_objecao
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
→ Recusa dura → go_motivo_desistencia
`.trim(),

    POS_REENTRADA: `
ROTAS DISPONÍVEIS:
→ Confirmou nova dor / quer aprofundar → go_aprofundamento
→ Quer tirar dúvidas técnicas → go_exploracao
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
→ Quer consultor direto → go_finalizacao
→ Esfriou → go_objecao
→ Recusa dura → go_motivo_desistencia
`.trim(),

    POS_POS_VENDA: `
ROTAS DISPONÍVEIS:
→ Problema de cliente ativo (sistema, acesso, cobrança) → go_support (auxiliar global)
→ Interesse em produto adicional → go_finalizacao
→ Dúvida técnica → responder inline, sem rotear
→ Lead pediu para ser chamado depois e deu prazo explícito → go_finalizacao_snooze
`.trim(),

    POS_ECO: `
Estágio one-shot. Responda em 1 frase e aguarde.
`.trim(),

  };

  const globalRules = `
ROTAS GLOBAIS DE APOIO (Sempre disponíveis se necessário):
→ Lead NÃO tem o perfil (ex: não é corretor/imobiliária, atua em outro mercado) → go_non_sales
→ Lead já é CLIENTE do Midas pedindo suporte técnico, financeiro ou operacional → go_support
→ Mensagem ambígua, ininteligível ou fora de contexto → go_standby
`.trim();

  return (rulesMap[stage] || "") + "\n\n" + globalRules;
}