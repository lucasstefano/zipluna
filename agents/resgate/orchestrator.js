// ── Agents ──────────────────────────────────────────────────
import {
  STAGES, stageToSessionStatus, isTerminal, RESGATE_LIMITS,
  hasMinimumQualification, getMissingFields, isPosStage,
} from "./constants.js";
import { PERSONA }                               from "./persona.js";
import { STAGE_PROMPTS }                         from "./stages.js";
import { INJECTION_PROMPTS, SIGNAL_TO_INJECTION } from "./injections.js";
import { buildDecisionPrompt }                   from "./decisionPrompt.js";
import { CONSULTOR_STAGES }                      from "./constants.js";
import { getRoutingToolsForStage, buildRoutingInstructions } from "./routingTools.js";

// ── Shared agents ───────────────────────────────────────────
import { pick as pickConsultor } from "../shared/consultorPicker.js";
import { search as searchRAG }   from "../shared/ragSearcher.js";

// ── Core (puro) ─────────────────────────────────────────────
import { mergeExtracted }   from "../../core/dataMerger.js";
import { unifyContact }     from "../../core/contactUnifier.js";
import { sanitizeObject, buildDadosRDFromEnrich } from "../../core/textUtils.js";
import { buildTranscript }  from "../../core/Transcriptbuilder.js";
import { ensureBrazilCode } from "../../core/phonenormalizer.js";

// ── Adapters ────────────────────────────────────────────────
import * as sessionStore from "../../adapters/firebase/sessionStore.js";
import * as messageStore from "../../adapters/firebase/messageStore.js";
import * as leadStore    from "../../adapters/firebase/leadStore.js";
import * as indexStore   from "../../adapters/firebase/indexStore.js";
import { generate as geminiGenerate, generateWithRouting } from "../../adapters/gemini/generate.js";

// ── Services ────────────────────────────────────────────────
import { detectAndEnrich }                       from "../../services/resgateEnricher.js";
import { classify }                              from "../../services/decisionService.js";
import { handle as handleFirstResponse }         from "../../services/firstResponseHandler.js";
import { generate as generateSummary }           from "../../services/summaryGenerator.js";
import { syncDesfecho }                          from "../../services/rdSyncService.js";
import { handleSnooze }                          from "../../services/snoozeService.js";
import { analyzeSite }                           from "../../services/SiteAnalyzer.js";
import { notifyResponsavel }                     from "../../services/notifyResponsavel.js";

// ── Config ──────────────────────────────────────────────────
import { isTestOrigin } from "../../config/testOrigins.js";
import { GENERATION }   from "../../config/generation.js";
import { tpHandler }    from "../shared/tpHandler.js";
import { assemble } from "./Assembler.js";
import { handleSweeper } from "../../services/watchdog.js";
import { db } from "../../adapters/firebase/connection.js";
import { buildFewShotBlock, pickExamples } from "../shared/fewShotExamples.js";

// =============================================================================
// HELPERS LOCAIS
// =============================================================================

function splitReplyBlocks(reply) {
  if (!reply || typeof reply !== "string") return [];
  return reply.split("##").map((b) => b.trim()).filter(Boolean);
}

function cleanBlockSeparators(reply) {
  if (!reply || typeof reply !== "string") return "";
  return reply.split("##").map((b) => b.trim()).filter(Boolean).join("\n");
}

function buildLeadData({
  dadosContato, dadosConversa, dadosRD, sessionData,
  resgateInfo, nextStage, duvidasTurns, motivo, resgateContext,
}) {
  return {
    dados_contato:                                  { ...dadosContato },

    // ── Identificação / perfil ─────────────────────────────────
    imobiliaria_ou_corretor:
      dadosConversa.imobiliaria_ou_corretor   || dadosRD.imobiliaria_ou_corretor   || null,

    // ── Dores / contexto ──────────────────────────────────────
    dores_principais:
      dadosConversa.dores_principais          || dadosRD.dores_principais          || null,

    // ── CRM/sistema atual (dois campos) ───────────────────────
    qual_sistema_voce_usa:
      dadosConversa.qual_sistema_voce_usa     || dadosRD.qual_sistema_voce_usa     || null,
    crm_em_uso:
      dadosConversa.crm_em_uso                || dadosRD.crm_em_uso                || null,

    // ── Volume ────────────────────────────────────────────────
    quantidade_de_usuarios:
      dadosConversa.quantidade_de_usuarios    || dadosRD.quantidade_de_usuarios    || null,

    // ── Digital ───────────────────────────────────────────────
    website:
      dadosConversa.website                   || dadosRD.website                   || null,

    // ── Qualificação comercial ─────────────────────────────────
    qual_o_desejo_do_cliente_crm_ou_site:
      dadosConversa.qual_o_desejo_do_cliente_crm_ou_site
        || dadosRD.qual_o_desejo_do_cliente_crm_ou_site  || null,
    foi_indicacao:
      dadosConversa.foi_indicacao             || dadosRD.foi_indicacao             || null,

    // ── Checklist de posses ───────────────────────────────────
    possui_creci:
      dadosConversa.possui_creci              || dadosRD.possui_creci              || null,
    possui_dominio:
      dadosConversa.possui_dominio            || dadosRD.possui_dominio            || null,
    possui_logo_identidade_visual:                                                  // NOVO
      dadosConversa.possui_logo_identidade_visual
        || dadosRD.possui_logo_identidade_visual         || null,
    possui_crm:
      dadosConversa.possui_crm                || dadosRD.possui_crm                || null,
    possui_site:
      dadosConversa.possui_site               || dadosRD.possui_site               || null,

    // ── Outros desejos (campo renomeado) ──────────────────────
    fora_crm_e_ou_site_o_cliente_precisa_de:                                        // RENOMEADO
      dadosConversa.fora_crm_e_ou_site_o_cliente_precisa_de
        || dadosRD.fora_crm_e_ou_site_o_cliente_precisa_de
        // fallback para deals gravados com nome antigo
        || dadosConversa.fora_crm_e_ou_site_o_cliente_tem_outro_desejo
        || dadosRD.fora_crm_e_ou_site_o_cliente_tem_outro_desejo
        || null,

    // ── Timeline ──────────────────────────────────────────────
    timeline:
      dadosConversa.timeline                  || dadosRD.timeline                  || null,

    // ── Controle interno ──────────────────────────────────────
    agent_mode:        "RESGATE",
    current_stage:     nextStage,
    duvidas_turns:     duvidasTurns,
    rd_deal_id:        resgateInfo?.dealId || dadosRD.rd_deal_id || null,
    resgate_deal_id:   resgateInfo?.dealId || sessionData.resgate_deal_id || null,
    resgate_tp:        resgateInfo?.tp     || sessionData.resgate_tp      || null,
    resgate_context:   resgateContext,
    lead_id:           sessionData.lead_id || null,
    resgate: {
      motivo_resgate:     motivo,
      motivo_perda_id:    sessionData.motivo_perda_id    || null,
      motivo_perda_label: sessionData.motivo_perda_label || null,
    },
  };
}

function buildDesfechoAnterior(stage, decision, sessionData) {
  const desfecho = { tipo: null, timestamp: new Date().toISOString() };
  if (stage === STAGES.FINALIZACAO) {
    desfecho.tipo = "sucesso";
  } else if (stage === STAGES.ENCERRADO) {
    desfecho.tipo         = "desistencia";
    desfecho.motivo_label = decision?.dados_extraidos?.motivo_perda || null;
  } else if (stage === STAGES.FINALIZACAO_SNOOZE) {
    const minutos          = decision?.snooze_minutos || 1440;
    desfecho.tipo          = minutos > 259200 ? "snooze_longo_perda" : "snooze_reagendado";
    desfecho.snooze_minutos = minutos;
  } else if (stage === STAGES.DESQUALIFICACAO) {
    desfecho.tipo = "desqualificacao";
  }
  return desfecho;
}

async function handleDealRevival(userId, origin, sessionData, leadData) {
  const rdDealId = sessionData.resgate_deal_id;
  if (!rdDealId) return;
  const { adicionarAnotacao } = await import("../../adapters/rdstation/dealSync.js");
  const nome          = leadData?.dados_contato?.nome || "Lead";
  const desfechoLabel = sessionData.desfecho_anterior?.tipo || "encerramento";
  await adicionarAnotacao({
    dealId: rdDealId,
    texto:  `🔄 [LUNA RESGATE] ${nome} voltou a interagir após ${desfechoLabel}. Deal reativado automaticamente.`,
  }).catch((err) => console.warn("[ORCHESTRATOR] revival annotation error:", err?.message));
  await sessionStore.update(userId, null, { desfecho_anterior: null, pos_ready: false }, origin);
  console.log(`[ORCHESTRATOR] Deal ${rdDealId} revivido após POS.`);
}

// =============================================================================
// ROTEAMENTO VIA FUNCTION CALL
// =============================================================================

function resolveRouteFromCall(routeCall, currentStage) {
  if (!routeCall) {
    return { nextStage: currentStage, snoozeMinutos: null, routeArgs: {} };
  }

  const { name, args = {} } = routeCall;

  const SIGNAL_TOOLS = new Set([
    "extract_dados", "signal_price", "signal_demo",
    "signal_trial",  "signal_product", "signal_audio", "signal_strike",
  ]);
  if (SIGNAL_TOOLS.has(name)) {
    return { nextStage: currentStage, snoozeMinutos: null, routeArgs: args };
  }

  const ROUTE_MAP = {
    go_aprofundamento:     STAGES.APROFUNDAMENTO,
    go_qualificacao:       STAGES.QUALIFICACAO,
    go_exploracao:         STAGES.EXPLORACAO,
    go_finalizacao:        STAGES.FINALIZACAO,
    go_objecao:            STAGES.OBJECAO,
    go_finalizacao_snooze: STAGES.FINALIZACAO_SNOOZE,
    go_motivo_desistencia: STAGES.MOTIVO_DESISTENCIA,
    go_encerrado:          STAGES.ENCERRADO,
    go_desqualificacao:    STAGES.DESQUALIFICACAO,
    go_non_sales:          STAGES.NON_SALES,
    go_support:            STAGES.SUPPORT,
    go_standby:            STAGES.STANDBY,
    // ── Cluster POS ──────────────────────────────────────────────
    go_pos_retorno_frio:   STAGES.POS_RETORNO_FRIO,
    go_pos_snooze_ativo:   STAGES.POS_SNOOZE_ATIVO,
    go_pos_pos_venda:      STAGES.POS_POS_VENDA,
    go_pos_requalificacao: STAGES.POS_REQUALIFICACAO,
    go_pos_reentrada:      STAGES.POS_REENTRADA,
    go_pos_eco:            STAGES.POS_ECO,
  };

  const destino = ROUTE_MAP[name];
  if (!destino) {
    console.warn(`[ORCHESTRATOR] routeCall desconhecido: ${name} — permanecendo em ${currentStage}`);
    return { nextStage: currentStage, snoozeMinutos: null, routeArgs: args };
  }

  const snoozeMinutos = name === "go_finalizacao_snooze"
    ? (args.snooze_minutos || 1440)
    : null;

  console.log(`[ORCHESTRATOR] Rota via function call: ${name} → ${destino}`);
  return { nextStage: destino, snoozeMinutos, routeArgs: args };
}

function buildDecisionFromRoute(routeCall, decisionAux) {
  const routeArgs        = routeCall?.args || {};
  const signalsFromTools = {};

  if (routeCall?.name === "signal_price")   signalsFromTools.PRICE_SIGNAL         = true;
  if (routeCall?.name === "signal_demo")    signalsFromTools.DEMO_SIGNAL          = true;
  if (routeCall?.name === "signal_trial")   signalsFromTools.TRIAL_SIGNAL         = true;
  if (routeCall?.name === "signal_product") signalsFromTools.PRODUCT_SIGNAL       = true;
  if (routeCall?.name === "signal_audio")   signalsFromTools.AUDIO_REQUEST_SIGNAL = true;

  return {
    dados_extraidos: {
      ...(decisionAux?.dados_extraidos || {}),
      ...(routeCall?.name === "extract_dados" ? routeArgs : {}),
    },
    signals: {
      ...(decisionAux?.signals || {}),
      ...signalsFromTools,
    },
    strike: routeCall?.name === "signal_strike"
      ? { add: true, reason: "Comportamento inadequado detectado pelo reply" }
      : (decisionAux?.strike || { add: false, reason: null }),
    plano_rag:         decisionAux?.plano_rag      || [],
    snooze_minutos:    routeCall?.name === "go_finalizacao_snooze"
      ? (routeArgs.snooze_minutos || 1440)
      : (decisionAux?.snooze_minutos || null),
    agreed_to_forward: routeCall?.name === "go_finalizacao",
    no_interest:       routeCall?.name === "go_motivo_desistencia" || routeCall?.name === "go_objecao",
    // passa desfecho_anterior para o StageCalculator usar na inferência POS
    desfecho_anterior: decisionAux?.desfecho_anterior || null,
  };
}

// =============================================================================
// HANDLER PRINCIPAL
// =============================================================================

export async function handleMessage(
  messageContent, userId, origin,
  telefone = null, context, messageId, incomingMessageType,
) {
  if (!userId || typeof userId !== "string")
    throw new Error("orchestrator: userId inválido");
  if (!messageContent || typeof messageContent !== "string")
    throw new Error("orchestrator: messageContent inválido");

  const rawPhone  = telefone || (origin === "whatsapp" ? userId : null);
  const phone       = ensureBrazilCode(rawPhone) || (origin === "whatsapp" ? userId : null);
  const ENABLE_RD = !isTestOrigin(origin);

  // ── 1. Carregar sessão + histórico ────────────────────────────────────────
  let [sessionData, history] = await Promise.all([
    sessionStore.load(userId, origin),
    messageStore.loadHistory(userId, origin),
  ]);
  await sessionStore.touch(userId, origin);

  if (context?.source === "sweeper") {
    const dealId = sessionData.resgate_deal_id || sessionData.rd_deal_id;
    
    // ── Tenta pegar o timestamp de várias fontes ──────────────────────────
    let lastUserMsgAt = null;

    // Prioridade 1: Buscar do documento de fluxo (lastLunaActionAt)
    if (dealId) {
      const fluxoDoc = await db.collection("luna_fluxo_resgate").doc(String(dealId)).get().catch(() => null);
      if (fluxoDoc?.exists) {
        lastUserMsgAt = fluxoDoc.data().lastMessageAt; 
      }
    }

    // Prioridade 2: Fallback para o histórico se o fluxo falhar
    if (!lastUserMsgAt) {
      const lastUserMsg = [...history].reverse().find(m => m.role === "user");
      lastUserMsgAt = lastUserMsg?.timestamp || lastUserMsg?.created_at || sessionData.updatedAt;
    }

    const leadData = buildLeadData({
      dadosContato:  sessionData.dados_contato  || {},
      dadosConversa: sessionData.dados_conversa || {},
      dadosRD:       sessionData.dados_rd       || {},
      sessionData,
      resgateInfo:   { dealId, tp: sessionData.resgate_tp },
      nextStage:     sessionData.current_stage,
      duvidasTurns:  sessionData.duvidas_turns  || 0,
      motivo:        sessionData.motivo_resgate || 1,
      resgateContext: sessionData.resgate_context || {},
    });

    const { action, reply } = await handleSweeper({
      userId,
      origin,
      sessionData,
      leadData,
      phone,
      lastUserMsgAt, // Passa o timestamp (objeto Firestore ou data)
      history,
    });

    return {
      userId,
      reply:          reply || [],
      handoff:        action === "closed",
      stage:          action === "closed" ? "ENCERRADO" : sessionData.current_stage,
      noReturn:       false,
      motivo_resgate: sessionData.motivo_resgate || 1,
      _sweeper:       true,
    };
  }

  // ── 2. Enriquecimento de resgate ──────────────────────────────────────────
  const resgateInfo = await detectAndEnrich({ phone, origin, session: sessionData });

  if (resgateInfo.isResgate && !resgateInfo.fromCache) {
    const rd                = resgateInfo.rdData || {};
    const dadosRDFromEnrich = buildDadosRDFromEnrich(rd, resgateInfo);

    if (resgateInfo.historico_resumo)     dadosRDFromEnrich.historico_resumo      = resgateInfo.historico_resumo;
    if (resgateInfo.data_entrada_resgate) dadosRDFromEnrich.data_entrada_resgate  = resgateInfo.data_entrada_resgate;

    await tpHandler({ resgateInfo, userId, origin });

    if (origin !== "whatsapp") {
      history = await messageStore.loadHistory(userId, origin);
    }

    const initialStage = STAGES.ABERTURA;
    console.log(`[ORCHESTRATOR] Estágio inicial: ${initialStage} (qualificação mínima: ${hasMinimumQualification(dadosRDFromEnrich)})`);
  
    const responsavelIdFromEnrich = resgateInfo.rdData?.rd_responsavel_id || null;

    await sessionStore.update(userId, null, {
      agent_mode:        "RESGATE",
      resgate_deal_id:   resgateInfo.dealId,
      resgate_tp:        resgateInfo.tp,
      resgate_enriched:  true,
      dados_rd:          dadosRDFromEnrich,
      current_stage:     initialStage,
      ...(responsavelIdFromEnrich && { rd_responsavel_id: responsavelIdFromEnrich }),
    }, origin);

    Object.assign(sessionData, {
      agent_mode:        "RESGATE",
      resgate_deal_id:   resgateInfo.dealId,
      resgate_tp:        resgateInfo.tp,
      resgate_enriched:  true,
      dados_rd:          dadosRDFromEnrich,
      current_stage:     initialStage,
      ...(responsavelIdFromEnrich && { rd_responsavel_id: responsavelIdFromEnrich }),
    });
  }

  // ── 3. Persistir mensagem do usuário ──────────────────────────────────────
  const turnCount   = (sessionData.turn_count || 0) + 1;
  const isFirstTurn = turnCount === 1;

  await messageStore.saveUserMessage(userId, origin, { text: messageContent, origin, messageId });
  await sessionStore.update(userId, null, { turn_count: turnCount, agent_mode: "RESGATE" }, origin);

  // ── 4. Primeira resposta: desativar régua ─────────────────────────────────
  if (isFirstTurn) {
    handleFirstResponse({
      leadId:   sessionData.lead_id || null,
      userId,
      origin,
      rdDealId: sessionData.resgate_deal_id || resgateInfo?.dealId || null,
    }).catch((err) => console.warn("[ORCHESTRATOR] firstResponse error:", err?.message));
  }

  // ── 5. Preparar contexto ──────────────────────────────────────────────────
  const dadosRD       = sessionData.dados_rd       || {};
  const dadosConvPrev = sessionData.dados_conversa || {};
  const prevStage     = sessionData.current_stage  || STAGES.ABERTURA;

  const camposFaltantesDecision = (
    prevStage === STAGES.QUALIFICACAO    ||
    prevStage === STAGES.EXPLORACAO      ||
    prevStage === STAGES.OBJECAO         ||
    prevStage === STAGES.POS_REQUALIFICACAO
  ) ? getMissingFields(dadosRD, dadosConvPrev) : [];

  // desfecho_anterior: disponível em todo o cluster POS
  const desfechoAnterior = isPosStage(prevStage)
    ? (sessionData.desfecho_anterior || null)
    : null;

  const STAGEAB = hasMinimumQualification(dadosRD) ? "ABERTURA_A" : "ABERTURA_B";

  // ── 6. Decision AUXILIAR ──────────────────────────────────────────────────
  const decisionAux = await classify({
    userMessage:   messageContent,
    history,
    dadosRD,
    dadosConversa: dadosConvPrev,
    meta: {
      current_stage:          prevStage,
      motivo_resgate:         sessionData.motivo_resgate || sessionData.resgate_tp || 1,
      campos_faltantes:       camposFaltantesDecision,
      desfecho_anterior:      desfechoAnterior,
      STAGE_AB:               STAGEAB,
      pergunta_direcao_feita: sessionData.pergunta_direcao_feita || false,
    },
    decisionPrompt: buildDecisionPrompt(prevStage),
  }).catch((err) => {
    console.warn("[ORCHESTRATOR] Decision auxiliar falhou:", err?.message);
    return {};
  });

  // Injeta desfecho_anterior na decision para o StageCalculator poder usar
  if (desfechoAnterior && decisionAux) {
    decisionAux.desfecho_anterior = desfechoAnterior;
  }

  // ── 7. Merge dados extraídos ──────────────────────────────────────────────
  const emailFallback = dadosRD.email || dadosRD.dados_contato?.email || null;
  const dadosConversa = mergeExtracted(dadosConvPrev, decisionAux?.dados_extraidos, phone, emailFallback);

  // ── 8. Unificar contato ───────────────────────────────────────────────────
  const dadosContato = unifyContact({
    convContato: dadosConversa.dados_contato || {},
    rdContato:   dadosRD.dados_contato       || {},
    dbContato:   {},
  });

  // ── 9. Análise de site (URL_PROVIDED_SIGNAL) ──────────────────────────────
  if (decisionAux?.signals?.URL_PROVIDED_SIGNAL) {
    const urlRaw =
      decisionAux?.dados_extraidos?.website?.trim?.() ||
      (typeof decisionAux?.dados_extraidos?.website === "string"
        ? decisionAux.dados_extraidos.website.trim()
        : null) || null;

    if (!urlRaw) {
      console.log("[ORCHESTRATOR] URL_PROVIDED_SIGNAL=true mas nenhuma URL extraída.");
    } else {
      const alreadyAnalyzed =
        dadosConversa?.site_analyzed === true &&
        dadosConversa?.website?.url?.toLowerCase?.() === urlRaw.toLowerCase();

      if (alreadyAnalyzed) {
        console.log(`[ORCHESTRATOR] Site ${urlRaw} já analisado — pulando.`);
      } else {
        const analysis = await analyzeSite(urlRaw);
        if (analysis.method === "error") {
          console.warn(`[ORCHESTRATOR] Erro na análise de site: ${analysis.error}`);
          dadosConversa.site_analysis_error = analysis.error;
        } else {
          if (typeof dadosConversa.website !== "object" || dadosConversa.website === null)
            dadosConversa.website = {};

          dadosConversa.website.url      = analysis.url_final;
          dadosConversa.website.tem_site = true;

          if (analysis.crm) {
            if (!dadosConversa.qual_sistema_voce_usa) dadosConversa.qual_sistema_voce_usa = analysis.crm;
            dadosConversa.site_crm_detected = analysis.crm;
          }

          dadosConversa.site_analyzed            = true;
          dadosConversa.site_analyzed_at         = new Date().toISOString();
          dadosConversa.site_analysis_confidence = analysis.confidence ?? "low";
          delete dadosConversa.site_analysis_error;

          console.log(`[ORCHESTRATOR] Site analisado via ${analysis.method} | CRM: ${analysis.crm ?? "nenhum"}`);
        }
      }
    }
  }

  // ── 10. Contadores de turno ───────────────────────────────────────────────
  const strikesCount    = sessionData.strikes_count || 0;
  const newStrikesCount = decisionAux?.strike?.add ? strikesCount + 1 : strikesCount;
  const motivo          = Number(resgateInfo?.tp || sessionData?.motivo_resgate || 1);

  // ── FIX 1: Enforcement duro de strikes ───────────────────────────────────
  // Dois gatilhos independentes para DESQUALIFICACAO:
  //   A) strike.grave=true  → encerramento IMEDIATO (xingamento direto, ameaça, assédio)
  //   B) newStrikesCount >= MAX_STRIKES → acúmulo de strikes leves
  // Em ambos os casos a IA não é consultada para rotear — o code força direto.

  const strikeGrave   = decisionAux?.strike?.grave === true;
  const strikeLimite  = newStrikesCount >= RESGATE_LIMITS.MAX_STRIKES;
  const deveDesqualificar = (strikeGrave || strikeLimite) && prevStage !== STAGES.DESQUALIFICACAO;

  if (deveDesqualificar) {
    const motivo_desq = strikeGrave
      ? `strike grave — ${decisionAux?.strike?.reason || "abuso direto"}`
      : `acúmulo de ${newStrikesCount} strikes leves`;
    console.warn(`[ORCHESTRATOR] DESQUALIFICACAO forçada: ${motivo_desq}`);

    const desqResgateContext = {
      tp_atual:       motivo,
      dealId:         resgateInfo?.dealId || sessionData.resgate_deal_id || null,
      nome:           "",
      rd_responsavel: null,
      rd_responsavel_id: null,
      desfecho_anterior: null,
    };

    const desqPrompt = assemble({
      persona:           PERSONA,
      stagePrompts:      STAGE_PROMPTS,
      injectionPrompts:  INJECTION_PROMPTS,
      signalToInjection: {},
      consultorStages:   CONSULTOR_STAGES,
      currentStage:      STAGES.DESQUALIFICACAO,
      dadosRD,
      dadosConversa:     dadosConvPrev,
      dadosContato:      unifyContact({ convContato: {}, rdContato: dadosRD.dados_contato || {}, dbContato: {} }),
      resgateContext:    desqResgateContext,
      decision:          decisionAux,
      ragContext:        "",
      strikesCount:      newStrikesCount,
      camposFaltantes:   [],
      STAGE_AB:          "",
      incomingMessageType,
    });

    const desqReply = await geminiGenerate({
      userMessage:  messageContent,
      history,
      systemPrompt: desqPrompt,
      temperature:  GENERATION.TOKENS.TEMPERATURE_DEFAULT,
      maxTokens:    GENERATION.TOKENS.MAX_TOKENS_REPLY,
    }) || "Por comportamento inadequado, o atendimento foi encerrado.";

    await persistTurn(userId, origin, STAGES.DESQUALIFICACAO, desqReply, desqPrompt, decisionAux, turnCount, {
      dadosRD,
      dadosConversa:     dadosConvPrev,
      dadosContato:      {},
      motivo,
      resgateInfo,
      sessionData,
      strikesCount:      newStrikesCount,
      posReady:          true,
      desfechoAnterior:  { tipo: "desqualificacao", motivo: motivo_desq, timestamp: new Date().toISOString() },
    });

    return {
      userId,
      reply:          splitReplyBlocks(desqReply),
      handoff:        true,
      stage:          STAGES.DESQUALIFICACAO,
      noReturn:       false,
      motivo_resgate: motivo,
    };
  }

  const duvidasTurns = prevStage === STAGES.EXPLORACAO
    ? (sessionData.duvidas_turns || 0) + 1
    : (sessionData.duvidas_turns || 0);

  const valorTurns = prevStage === STAGES.EXPLORACAO
    ? (sessionData.valor_turns  || 0) + 1
    : (sessionData.valor_turns  || 0);

  const sdrTurns = prevStage === STAGES.QUALIFICACAO
    ? (sessionData.sdr_turns || 0) + 1
    : (sessionData.sdr_turns || 0);

  const aprofundamentoTurns = prevStage === STAGES.APROFUNDAMENTO
    ? (sessionData.aprofundamento_turns || 0) + 1
    : (sessionData.aprofundamento_turns || 0);

  // ── 11. RAG ───────────────────────────────────────────────────────────────
  const ragContext = await searchRAG(decisionAux, messageContent);

  // ── 12. Contexto de resgate para o prompt ─────────────────────────────────
  const resgateContext = {
    tp_atual:          motivo,
    dealId:            resgateInfo?.dealId || sessionData.resgate_deal_id || null,
    nome:              dadosContato.nome || resgateInfo?.nome || "",
    rd_responsavel:    dadosRD?.rd_responsavel || null,
    rd_responsavel_id: dadosRD?.rd_responsavel_id || null,
    dores_principais:  dadosRD?.dores_principais  || dadosConversa?.dores_principais  || null,
    qual_sistema_voce_usa: dadosRD?.qual_sistema_voce_usa || dadosConversa?.qual_sistema_voce_usa || null,
    imobiliaria_ou_corretor: dadosRD?.imobiliaria_ou_corretor || dadosConversa?.imobiliaria_ou_corretor || null,
    snooze_minutos:    null,
    // injeta desfecho para o Assembler poder incluir no prompt
    desfecho_anterior: desfechoAnterior,
  };

  // ── 13. Campos faltantes (pós-merge) ──────────────────────────────────────
  // OBJECAO e EXPLORACAO também precisam saber dos campos faltantes:
  // se o lead aceitar ir ao consultor sem ter sido qualificado, devemos
  // oferecer qualificação primeiro (ou redirecionar para QUALIFICACAO).
  const STAGES_COM_CAMPOS = new Set([
    STAGES.QUALIFICACAO,
    STAGES.EXPLORACAO,
    STAGES.OBJECAO,
    STAGES.POS_REQUALIFICACAO,
  ]);

  const camposFaltantesAtual = STAGES_COM_CAMPOS.has(prevStage)
    ? getMissingFields(dadosConversa, dadosRD)
    : [];

  // Flag para o StageCalculator: FORWARD_ACCEPTED mas ainda tem campos → forçar QUALIFICACAO
  if (
    decisionAux?.signals?.FORWARD_ACCEPTED_SIGNAL &&
    camposFaltantesAtual.length > 0 &&
    (prevStage === STAGES.OBJECAO || prevStage === STAGES.EXPLORACAO)
  ) {
    if (decisionAux) decisionAux.deve_qualificar_antes = true;
  }

  // auto-advance POS_REQUALIFICACAO quando todos os campos foram coletados
  if (prevStage === STAGES.POS_REQUALIFICACAO && camposFaltantesAtual.length === 0) {
    if (decisionAux) decisionAux.pos_requalificacao_completa = true;
  }

  // ── 14. STAGE_AB dinâmico ─────────────────────────────────────────────────
  const STAGE_AB = hasMinimumQualification(dadosRD)
    ? ""
    : "";

  // ── 16. Montar prompt + routing instructions ──────────────────────────────
  const leadData = buildLeadData({
    dadosContato, dadosConversa, dadosRD, sessionData,
    resgateInfo, nextStage: prevStage, duvidasTurns, motivo, resgateContext,
  });

  const fewShotExamples = await pickExamples({
    currentStage:       prevStage,
    signals:            decisionAux?.signals || {},
    currentUserMessage: messageContent,
  });
  const fewShotBlock = buildFewShotBlock(fewShotExamples);
 
  const systemInstruction = assemble({
    persona:           PERSONA,
    stagePrompts:      STAGE_PROMPTS,
    injectionPrompts:  INJECTION_PROMPTS,
    signalToInjection: SIGNAL_TO_INJECTION,
    consultorStages:   CONSULTOR_STAGES,
    currentStage:      prevStage,
    dadosRD,
    dadosConversa,
    dadosContato,
    resgateContext,
    decision:          decisionAux,
    ragContext,
    strikesCount:      newStrikesCount,
    camposFaltantes:   camposFaltantesAtual,
    STAGE_AB,
    incomingMessageType,
    fewShotBlock,    
  });

  const routingInstructions = buildRoutingInstructions(prevStage, camposFaltantesAtual);
  const systemPromptFinal  =`${systemInstruction}\n\n${routingInstructions}`;

  const routingTools = getRoutingToolsForStage(prevStage);

  // ── 17. Gerar resposta com function calling ───────────────────────────────
  const { reply: rawReply, routeCall } = await generateWithRouting({
    userMessage:  messageContent,
    history,
    systemPrompt: systemPromptFinal,
    routingTools,
    temperature:  GENERATION.TOKENS.TEMPERATURE_DEFAULT,
    maxTokens:    GENERATION.TOKENS.MAX_TOKENS_REPLY,
  });

  // ── 18. Resolver próximo estágio ──────────────────────────────────────────
  const { nextStage, snoozeMinutos, routeArgs } = resolveRouteFromCall(routeCall, prevStage);

  const decision = buildDecisionFromRoute(routeCall, decisionAux);

  // ── 19. Se routeCall sem reply: regenerar no novo estágio ─────────────────
  let reply = rawReply;
  let finalSystemPrompt = systemPromptFinal;

  if (routeCall && nextStage !== prevStage) {
    const systemForNewStage = assemble({
      persona:           PERSONA,
      stagePrompts:      STAGE_PROMPTS,
      injectionPrompts:  INJECTION_PROMPTS,
      signalToInjection: SIGNAL_TO_INJECTION,
      consultorStages:   CONSULTOR_STAGES,
      currentStage:      nextStage,
      dadosRD,
      dadosConversa,
      dadosContato,
      resgateContext,
      decision:          decisionAux,
      ragContext,
      strikesCount:      newStrikesCount,
      camposFaltantes:   camposFaltantesAtual,
      STAGE_AB,
      incomingMessageType,
      fewShotBlock,  
    });

    const routingForNewStage  = buildRoutingInstructions(nextStage, camposFaltantesAtual);
    finalSystemPrompt = `${systemForNewStage}\n\n${routingForNewStage}`;

    reply = await geminiGenerate({
      userMessage:  messageContent,
      history,
      systemPrompt: finalSystemPrompt,
      temperature:  GENERATION.TOKENS.TEMPERATURE_DEFAULT,
      maxTokens:    GENERATION.TOKENS.MAX_TOKENS_REPLY,
    });
  }

  if (!reply) reply = "Desculpe, tive um problema técnico. Pode tentar de novo?";

  // ── 20. Flags de desfecho ─────────────────────────────────────────────────
  const isDesistencia = nextStage === STAGES.ENCERRADO && prevStage === STAGES.MOTIVO_DESISTENCIA;
  const isSuccess     = nextStage === STAGES.FINALIZACAO;
  const isSnooze      = nextStage === STAGES.FINALIZACAO_SNOOZE;

  // isRevival: lead saiu do cluster POS para um estágio de venda ativo
  const POS_CLUSTER = new Set([
    STAGES.POS_FINALIZACAO,
    STAGES.POS_ECO,
    STAGES.POS_SNOOZE_ATIVO,
    STAGES.POS_RETORNO_FRIO,
    STAGES.POS_POS_VENDA,
    STAGES.POS_REQUALIFICACAO,
    STAGES.POS_REENTRADA,
  ]);
  const isRevival = (
    POS_CLUSTER.has(prevStage) &&
    decisionAux?.signals?.RETURN_INTEREST_SIGNAL &&
    !POS_CLUSTER.has(nextStage) &&
    nextStage !== STAGES.OBJECAO &&
    nextStage !== STAGES.MOTIVO_DESISTENCIA
  );

  const posReady = isTerminal(nextStage);

  // noReturn: dispara menu de motivos apenas na primeira entrada em MOTIVO_DESISTENCIA
  const noReturn = nextStage === STAGES.MOTIVO_DESISTENCIA && prevStage !== STAGES.MOTIVO_DESISTENCIA;

  // ── 21. Persistir tudo ────────────────────────────────────────────────────
  await persistTurn(userId, origin, nextStage, reply, finalSystemPrompt, decisionAux, turnCount, {
    dadosRD,
    phone,
    dadosConversa,
    dadosContato,
    duvidasTurns,
    valorTurns,
    sdrTurns,
    aprofundamentoTurns,
    motivo,
    resgateInfo,
    sessionData,
    snoozeMinutos,
    posReady,
    strikesCount: newStrikesCount,
    ...(posReady && { desfechoAnterior: buildDesfechoAnterior(nextStage, decision, sessionData) }),
  });

  // ── 22. Desfecho: RD Station + summary ────────────────────────────────────
  if ((isDesistencia || isSuccess || isSnooze) && ENABLE_RD) {
    try {
      const finalHistory = [
        ...history,
        { role: "user",  text: messageContent },
        { role: "model", text: cleanBlockSeparators(reply) },
      ];
      const summary    = await generateSummary(finalHistory, leadData);
      const transcript = buildTranscript(history, messageContent, cleanBlockSeparators(reply));

      leadData.conversation_summary      = summary;
      leadData.conversation_history_text = transcript;

      if (isSnooze) {
        const currentTp = Number(resgateInfo?.tp || sessionData?.resgate_tp || 1);
        await handleSnooze({
          dealId:        sessionData.resgate_deal_id || resgateInfo?.dealId,
          snoozeMinutos,
          currentTp,
          leadData,
          origin,
          userId,
          phone,
          summary:  leadData.conversation_summary || "",
        });
      } else {
        const dealIdParaSync = sessionData.lead_id || sessionData.resgate_deal_id || resgateInfo?.dealId;
        if (!dealIdParaSync) {
          console.error(
            "[ORCHESTRATOR] syncDesfecho ABORTADO — lead_id e resgate_deal_id são ambos null.",
            { userId, origin, prevStage, nextStage, isDesistencia, isSuccess }
          );
        } else {
          await syncDesfecho(
            dealIdParaSync,
            leadData,
            origin,
            { isDesistencia, isSuccess },
          );
        }
      }
    } catch (err) {
      console.warn("[ORCHESTRATOR] desfecho/snooze error:", err?.message);
    }
  }

  // ── 22b. Notificar responsável (fire-and-forget) ──────────────────────────
  if (isSuccess && ENABLE_RD) {
    const responsavelId =
      dadosRD.rd_responsavel_id       ||
      sessionData.rd_responsavel_id   ||
      null;

    const dealIdParaNotify =
      sessionData.lead_id             ||
      sessionData.resgate_deal_id     ||
      resgateInfo?.dealId             ||
      null;

    if (responsavelId && dealIdParaNotify) {
      notifyResponsavel({
        dealId:        dealIdParaNotify,
        responsavelId,
        leadData,
        origin,
      }).catch((err) => console.warn("[ORCHESTRATOR] notifyResponsavel error:", err?.message));
    } else {
      console.log(
        "[ORCHESTRATOR] notifyResponsavel ignorado — sem responsavelId ou dealId.",
        { responsavelId, dealIdParaNotify },
      );
    }
  }

  // ── 23. Revival ───────────────────────────────────────────────────────────
  if (isRevival && ENABLE_RD) {
    try {
      await handleDealRevival(userId, origin, sessionData, leadData);
    } catch (err) {
      console.warn("[ORCHESTRATOR] revival error:", err?.message);
    }
  }

  return {
    userId,
    reply:          splitReplyBlocks(reply),
    handoff:        isTerminal(nextStage),
    stage:          nextStage,
    noReturn,
    motivo_resgate: motivo,
  };
}

// =============================================================================
// PERSIST TURN
// =============================================================================
const FIRESTORE_COLLECTION = process.env.FIRESTORE_COLLECTION;

async function persistTurn(userId, origin, stage, reply, prompt, decision, turnCount, extra = {}) {
  await messageStore.saveModelMessage(userId, origin, {
    text: cleanBlockSeparators(reply),
    debugInfo: {
      prompt_used:    prompt,
      decision_data:  decision,
      current_stage:  stage,
      turn_count:     turnCount,
      snooze_minutos: extra.snoozeMinutos || null,
    },
  });

  let persistStage = stage;
  if (extra.posReady) persistStage = STAGES.POS_FINALIZACAO;

  const sessionPatch = {
    session_status: stageToSessionStatus(persistStage),
    current_stage:  persistStage,
  };

  if (extra.dadosRD)                            sessionPatch.dados_rd             = sanitizeObject(extra.dadosRD);
  if (extra.dadosConversa)                      sessionPatch.dados_conversa       = sanitizeObject(extra.dadosConversa);
  if (extra.dadosContato)                       sessionPatch.dados_contato        = sanitizeObject(extra.dadosContato);
  if (extra.duvidasTurns        !== undefined)  sessionPatch.duvidas_turns        = extra.duvidasTurns;
  if (extra.valorTurns          !== undefined)  sessionPatch.valor_turns          = extra.valorTurns;
  if (extra.sdrTurns            !== undefined)  sessionPatch.sdr_turns            = extra.sdrTurns;
  if (extra.aprofundamentoTurns !== undefined)  sessionPatch.aprofundamento_turns = extra.aprofundamentoTurns;
  if (extra.motivo)                             sessionPatch.motivo_resgate       = extra.motivo;
  if (extra.snoozeMinutos)                      sessionPatch.snooze_minutos       = extra.snoozeMinutos;
  if (extra.strikesCount        !== undefined)  sessionPatch.strikes_count        = extra.strikesCount;
  if (extra.posReady            !== undefined)  sessionPatch.pos_ready            = extra.posReady;
  if (extra.desfechoAnterior)                   sessionPatch.desfecho_anterior    = extra.desfechoAnterior;

  // Persiste o ID do responsável na raiz da sessão para lookup rápido na finalização
  const responsavelId = extra.dadosRD?.rd_responsavel_id || null;
  if (responsavelId) sessionPatch.rd_responsavel_id = responsavelId;

  const dealIdParaFluxo = extra?.resgateInfo?.dealId || extra?.sessionData?.resgate_deal_id;
  
  if (dealIdParaFluxo && persistStage !== STAGES.POS_FINALIZACAO) {
    await db.collection(FIRESTORE_COLLECTION).doc(String(dealIdParaFluxo)).set(
      {
        conversa_stage: persistStage,
        lastMessageAt:  new Date(),
        updatedAt:      new Date(),
        lunaRespondeu:  true,
        dealId:         String(dealIdParaFluxo),         // ← fix 2
        phone:          extra.phone || null,             // ← fix 2
      },
      { merge: true }
    ).catch((err) => console.warn(`[ORCHESTRATOR] Erro ao atualizar fluxo:`, err.message));
  }

  await sessionStore.update(userId, null, sessionPatch, origin);
}