#!/usr/bin/env node
/**
 * mock-orchestrator.js
 *
 * REPL de conversa focado em terminal limpo (User, Luna e Stage).
 * Executa o pipeline completo sem salvar em banco ou disparar integrações.
 *
 * USO:
 * node mock-orchestrator.js [--tp=1] [--debug] [--preset=corretor_sem_crm]
 *
 * COMANDOS:
 * /stage       — mostra estágio atual e turnos
 * /dados       — mostra dados coletados e faltantes
 * /prompt      — imprime o último system prompt
 * /decision    — mostra última decision (JSON)
 * /set k=v     — injeta dado em dados_conversa
 * /setrd k=v   — injeta dado em dados_rd
 * /stage X     — força transição
 * /reset       — reinicia a sessão
 * /quit        — sai
 */

import "dotenv/config";
import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

// =============================================================================
// IMPORTS DO PROJETO
// =============================================================================
import { STAGES, getMissingFields, hasMinimumQualification } from "./agents/resgate/constants.js";
import { PERSONA }                               from "./agents/resgate/persona.js";
import { STAGE_PROMPTS }                         from "./agents/resgate/stages.js";
import { INJECTION_PROMPTS, SIGNAL_TO_INJECTION } from "./agents/resgate/injections.js";
import { CONSULTOR_STAGES }                      from "./agents/resgate/constants.js";
import { getRoutingToolsForStage, buildRoutingInstructions } from "./agents/resgate/routingTools.js";
import { assemble }                              from "./agents/resgate/Assembler.js";

import { classify }                              from "./services/decisionService.js";
import { mergeExtracted }                        from "./core/dataMerger.js";
import { unifyContact }                          from "./core/contactUnifier.js";
import { generate as geminiGenerate, generateWithRouting } from "./adapters/gemini/generate.js";
import { GENERATION }                            from "./config/generation.js";
import { search as searchRAG }                   from "./agents/shared/ragSearcher.js";
import { buildFewShotBlock, pickExamples }       from "./agents/shared/fewShotExamples.js";

// =============================================================================
// CORES P/ TERMINAL
// =============================================================================
const c = {
  green:   (s) => `\x1b[32m${s}\x1b[0m`,
  red:     (s) => `\x1b[31m${s}\x1b[0m`,
  yellow:  (s) => `\x1b[33m${s}\x1b[0m`,
  cyan:    (s) => `\x1b[36m${s}\x1b[0m`,
  magenta: (s) => `\x1b[35m${s}\x1b[0m`,
  bold:    (s) => `\x1b[1m${s}\x1b[0m`,
  dim:     (s) => `\x1b[2m${s}\x1b[0m`,
};

// =============================================================================
// PRESETS
// =============================================================================
const PRESETS = {
  vazio: {
    dadosRD:  {},
    dadosContato: { nome: "Teste Lead" },
    templateMessages: [
      { role: "model", text: "Oi, Teste Lead! Tudo bem? Você começou um atendimento com a gente para conhecer o Midas, mas a conversa acabou parando no meio 😊. Quer retomar agora por aqui?" },
    ],
  },
  corretor_sem_crm: {
    dadosRD: {
      imobiliaria_ou_corretor: "Corretor",
      historico_resumo:        "Cadastrou-se há 3 meses, não respondeu ao primeiro contato.",
    },
    dadosContato: { nome: "Carlos Melo", telefone: "5511999990001" },
    templateMessages: [
      { role: "model", text: "Oi, Carlos! Tudo bem? Você se cadastrou pra conhecer o Midas, mas a conversa acabou parando no meio 😊. Quer retomar agora por aqui?" },
    ],
  },
  imobiliaria_kenlo: {
    dadosRD: {
      imobiliaria_ou_corretor: "Imobiliária",
      dores_principais:        "CRM atual muito caro e sem suporte",
      qual_sistema_voce_usa:   "Kenlo",
      crm_em_uso:              "Kenlo",
      quantidade_de_usuarios:  "8",
      website:                 "https://imobiliariateste.com.br",
      historico_resumo:        "Demonstrou interesse em troca de CRM, perdeu no preço.",
    },
    dadosContato: { nome: "Ana Souza", telefone: "5511988880002" },
    templateMessages: [
      { role: "model", text: "Oi, Ana! Tudo bem? Você se cadastrou pra conhecer o Midas, mas a conversa acabou parando no meio 😊. Quer retomar agora por aqui?" },
    ],
  },
  retorno_frio: {
    dadosRD: {
      imobiliaria_ou_corretor: "Corretor",
      dores_principais:        "Não tinha certeza do investimento",
      qual_sistema_voce_usa:   "Nenhum",
      historico_resumo:        "Desistiu na etapa de negociação, disse que não era o momento.",
    },
    dadosContato: { nome: "Pedro Lima" },
    desfechoAnterior: {
      tipo:      "desistencia",
      timestamp: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString(),
    },
  },
};

// =============================================================================
// ESTADO EM MEMÓRIA
// =============================================================================
function createSession(preset = "vazio", tp = 1) {
  const p = PRESETS[preset] || PRESETS.vazio;
  return {
    current_stage:      STAGES.ABERTURA,
    turn_count:         0,
    strikes_count:      0,
    duvidas_turns:      0,
    sdr_turns:          0,
    aprofundamento_turns: 0,
    motivo_resgate:     tp,
    dados_rd:           { ...(p.dadosRD || {}), dados_contato: p.dadosContato || {} },
    dados_conversa:     {},
    dados_contato:      p.dadosContato || {},
    desfecho_anterior:  p.desfechoAnterior || null,
    resgate_deal_id:    "MOCK_DEAL_001",
    lead_id:            "MOCK_LEAD_001",
  };
}

function createInitialHistory(preset = "vazio") {
  const p = PRESETS[preset] || PRESETS.vazio;
  return (p.templateMessages || []).map(m => ({ role: m.role, text: m.text }));
}

function parseArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const [k, v] = arg.replace(/^--/, "").split("=");
    args[k] = v ?? true;
  }
  return args;
}

// =============================================================================
// PROCESSAMENTO
// =============================================================================
async function processMessage(messageContent, session, history, debugMode) {
  const prevStage     = session.current_stage;
  const dadosRD       = session.dados_rd       || {};
  const dadosConvPrev = session.dados_conversa || {};

  const isPosStage = [
    STAGES.POS_FINALIZACAO, STAGES.POS_ECO, STAGES.POS_SNOOZE_ATIVO,
    STAGES.POS_RETORNO_FRIO, STAGES.POS_POS_VENDA, STAGES.POS_REQUALIFICACAO,
    STAGES.POS_REENTRADA,
  ].includes(prevStage);

  const desfechoAnterior = isPosStage ? (session.desfecho_anterior || null) : null;

  const camposForDecision = [
    STAGES.QUALIFICACAO, STAGES.EXPLORACAO, STAGES.OBJECAO, STAGES.POS_REQUALIFICACAO,
  ].includes(prevStage) ? getMissingFields(dadosRD, dadosConvPrev) : [];

  if (debugMode) process.stdout.write(c.dim(" [classificando...] "));
  const decisionAux = await classify({
    userMessage:   messageContent,
    history,
    dadosRD,
    dadosConversa: dadosConvPrev,
    meta: {
      current_stage:          prevStage,
      motivo_resgate:         session.motivo_resgate || 1,
      campos_faltantes:       camposForDecision,
      desfecho_anterior:      desfechoAnterior,
      STAGE_AB:               hasMinimumQualification(dadosRD) ? "ABERTURA_A" : "ABERTURA_B",
      pergunta_direcao_feita: session.pergunta_direcao_feita || false,
    },
  }).catch(() => ({}));

  if (desfechoAnterior && decisionAux) decisionAux.desfecho_anterior = desfechoAnterior;
  if (debugMode) console.log(c.dim("ok"));

  const dadosConversa = mergeExtracted(dadosConvPrev, decisionAux?.dados_extraidos, null, null);
  const dadosContato  = unifyContact({
    convContato: dadosConversa.dados_contato || {},
    rdContato:   dadosRD.dados_contato       || {},
    dbContato:   {},
  });

  const newStrikesCount = decisionAux?.strike?.add ? session.strikes_count + 1 : session.strikes_count;
  const ragContext = await searchRAG(decisionAux, messageContent).catch(() => "");

  const STAGES_COM_CAMPOS = new Set([STAGES.QUALIFICACAO, STAGES.EXPLORACAO, STAGES.OBJECAO, STAGES.POS_REQUALIFICACAO]);
  const camposFaltantes = STAGES_COM_CAMPOS.has(prevStage) ? getMissingFields(dadosConversa, dadosRD) : [];

  const resgateContext = {
    tp_atual:          session.motivo_resgate || 1,
    dealId:            session.resgate_deal_id,
    nome:              dadosContato.nome || "",
    rd_responsavel:    dadosRD.rd_responsavel || null,
    rd_responsavel_id: null,
    desfecho_anterior: desfechoAnterior,
  };

  const fewShotExamples = await pickExamples({ currentStage: prevStage, signals: decisionAux?.signals || {}, currentUserMessage: messageContent }).catch(() => []);
  const fewShotBlock = buildFewShotBlock(fewShotExamples);
  const STAGE_AB = hasMinimumQualification(dadosRD) ? STAGE_PROMPTS.APROFUNDAMENTO_A : STAGE_PROMPTS.APROFUNDAMENTO_B;

  const systemInstruction = assemble({
    persona: PERSONA, stagePrompts: STAGE_PROMPTS, injectionPrompts: INJECTION_PROMPTS, signalToInjection: SIGNAL_TO_INJECTION,
    consultorStages: CONSULTOR_STAGES, currentStage: prevStage, dadosRD, dadosConversa, dadosContato, resgateContext,
    decision: decisionAux, ragContext, strikesCount: newStrikesCount, camposFaltantes, STAGE_AB, incomingMessageType: "text", fewShotBlock,
  });

  const routingInstructions = buildRoutingInstructions(prevStage, camposFaltantes);
  const systemPromptFinal   = `${systemInstruction}\n\n${routingInstructions}`;
  const routingTools        = getRoutingToolsForStage(prevStage);

  if (debugMode) process.stdout.write(c.dim(" [gerando resposta...] "));
  const { reply: rawReply, routeCall } = await generateWithRouting({
    userMessage: messageContent, history, systemPrompt: systemPromptFinal, routingTools,
    temperature: GENERATION.TOKENS.TEMPERATURE_DEFAULT, maxTokens: GENERATION.TOKENS.MAX_TOKENS_REPLY,
  });
  if (debugMode) console.log(c.dim(`ok${routeCall ? ` [rota: ${routeCall.name}]` : ""}`));

  const ROUTE_MAP = {
    go_aprofundamento: STAGES.APROFUNDAMENTO, go_qualificacao: STAGES.QUALIFICACAO, go_exploracao: STAGES.EXPLORACAO,
    go_finalizacao: STAGES.FINALIZACAO, go_objecao: STAGES.OBJECAO, go_finalizacao_snooze: STAGES.FINALIZACAO_SNOOZE,
    go_motivo_desistencia: STAGES.MOTIVO_DESISTENCIA, go_encerrado: STAGES.ENCERRADO, go_desqualificacao: STAGES.DESQUALIFICACAO,
    go_pos_retorno_frio: STAGES.POS_RETORNO_FRIO, go_pos_snooze_ativo: STAGES.POS_SNOOZE_ATIVO, go_pos_pos_venda: STAGES.POS_POS_VENDA,
    go_pos_requalificacao: STAGES.POS_REQUALIFICACAO, go_pos_reentrada: STAGES.POS_REENTRADA, go_pos_eco: STAGES.POS_ECO,
  };

  const SIGNAL_TOOLS = new Set(["extract_dados", "signal_price", "signal_demo", "signal_trial", "signal_product", "signal_audio", "signal_strike"]);

  let nextStage = prevStage;
  if (routeCall && !SIGNAL_TOOLS.has(routeCall.name)) {
    nextStage = ROUTE_MAP[routeCall.name] || prevStage;
  }

  let reply = rawReply;
  if (routeCall && nextStage !== prevStage) {
    if (debugMode) process.stdout.write(c.dim(` [regenerando para ${nextStage}...] `));
    const systemForNew = assemble({
      persona: PERSONA, stagePrompts: STAGE_PROMPTS, injectionPrompts: INJECTION_PROMPTS, signalToInjection: SIGNAL_TO_INJECTION,
      consultorStages: CONSULTOR_STAGES, currentStage: nextStage, dadosRD, dadosConversa, dadosContato, resgateContext,
      decision: decisionAux, ragContext, strikesCount: newStrikesCount, camposFaltantes, STAGE_AB, incomingMessageType: "text", fewShotBlock,
    });
    const routingForNew = buildRoutingInstructions(nextStage, camposFaltantes);

    reply = await geminiGenerate({
      userMessage: messageContent, history, systemPrompt: `${systemForNew}\n\n${routingForNew}`,
      temperature: GENERATION.TOKENS.TEMPERATURE_DEFAULT, maxTokens: GENERATION.TOKENS.MAX_TOKENS_REPLY,
    });
    if (debugMode) console.log(c.dim("ok"));
  }

  if (!reply) reply = "Desculpe, tive um problema técnico. Pode tentar de novo?";

  session.current_stage = nextStage;
  session.turn_count += 1;
  session.strikes_count = newStrikesCount;
  session.dados_conversa = dadosConversa;
  session.dados_contato = dadosContato;

  history.push({ role: "user",  text: messageContent });
  history.push({ role: "model", text: reply });

  const replyBlocks = reply.split("##").map(b => b.trim()).filter(Boolean);
  return { reply: replyBlocks, nextStage, prevStage, transitioned: nextStage !== prevStage, decisionAux, systemPromptFinal };
}

// =============================================================================
// REPL LIMPO E DIRETO
// =============================================================================
async function main() {
  const args = parseArgs();
  const debug = args.debug === true || args.debug === "true";

  const rl = readline.createInterface({ input: stdin, output: stdout });
  let preset = args.preset;

  // ── MENU INTERATIVO PARA ESCOLHA DE PERFIL ──
  if (!preset) {
    console.clear();
    console.log(c.bold(c.cyan("=======================================")));
    console.log(c.bold(c.cyan("   LUNA SIMULATOR - ESCOLHA O PERFIL   ")));
    console.log(c.bold(c.cyan("=======================================\n")));

    const keys = Object.keys(PRESETS);
    keys.forEach((k, i) => {
      console.log(`  ${c.yellow(i + 1)}. ${k}`);
    });

    const answer = await rl.question(`\nDigite o número do perfil (1-${keys.length}): `);
    const idx = parseInt(answer) - 1;
    preset = keys[idx] ? keys[idx] : "vazio";
  }

  console.clear();
  console.log(c.bold(c.cyan("\n🌙 LUNA — MOCK ORCHESTRATOR")));
  console.log(c.dim(`Preset selecionado: ${preset} | Comandos: /stage, /dados, /prompt, /reset, /quit\n`));

  let session = createSession(preset, Number(args.tp || 1));
  let history = createInitialHistory(preset);
  let lastResult = null;

  if (history.length > 0) {
    const startMsg = history[history.length - 1].text;
    console.log(`${c.bold(c.green("Luna"))} ${c.dim(`[${session.current_stage}]`)}:`);
    console.log(`  ${c.dim(startMsg)}\n`);
  }

  const ask = async () => {
    const stageStr = c.dim(`[${session.current_stage}]`);
    return await rl.question(`${c.bold(c.cyan("Você"))} ${stageStr}> `);
  };

  while (true) {
    let input;
    try { input = await ask(); } catch { break; }

    const trimmed = (input || "").trim();
    if (!trimmed) continue;

    // ── COMANDOS INTERNOS (Mantido igual) ──
    if (trimmed.startsWith("/")) {
      const [cmd, ...rest] = trimmed.slice(1).split(" ");
      const arg = rest.join(" ").trim();

      if (cmd === "quit" || cmd === "q") break;

      if (cmd === "stage") {
        if (arg) {
          if (STAGES[arg.toUpperCase()]) {
            session.current_stage = STAGES[arg.toUpperCase()];
            console.log(c.green(`\n✓ Estágio forçado para ${arg.toUpperCase()}\n`));
          } else console.log(c.red(`\n✗ Estágio inválido.\n`));
        } else {
          console.log(`\nEstágio: ${c.bold(session.current_stage)} | Turnos: ${session.turn_count}\n`);
        }
        continue;
      }

      if (cmd === "dados") {
        console.log(`\n${c.bold("DADOS CONVERSA:")}`);
        console.log(session.dados_conversa);
        console.log(`\n${c.bold("DADOS RD:")}`);
        console.log(session.dados_rd);
        console.log("\n");
        continue;
      }

      if (cmd === "decision" && lastResult?.decisionAux) {
        console.log("\n" + JSON.stringify(lastResult.decisionAux, null, 2) + "\n");
        continue;
      }

      if (cmd === "prompt" && lastResult?.systemPromptFinal) {
        console.log(`\n${c.dim("─".repeat(60))}\n${lastResult.systemPromptFinal}\n${c.dim("─".repeat(60))}\n`);
        continue;
      }

      if (cmd === "reset") {
        session = createSession(preset, Number(args.tp || 1));
        history = createInitialHistory(preset);
        console.log(c.yellow("\n✓ Sessão reiniciada.\n"));
        continue;
      }

      if ((cmd === "set" || cmd === "setrd") && arg.includes("=")) {
        const [k, v] = arg.split("=");
        if (cmd === "set") session.dados_conversa[k.trim()] = v.trim();
        if (cmd === "setrd") session.dados_rd[k.trim()] = v.trim();
        console.log(c.green(`\n✓ ${k.trim()} atualizado.\n`));
        continue;
      }

      console.log(c.red(`\n✗ Comando desconhecido.\n`));
      continue;
    }

    // ── FLUXO PRINCIPAL (Mantido igual) ──
    try {
      lastResult = await processMessage(trimmed, session, history, debug);

      if (lastResult.transitioned) {
        console.log(c.magenta(`\n[!] Transição de Estágio: ${lastResult.prevStage} → ${lastResult.nextStage}`));
      } else {
        console.log(); 
      }

      console.log(`${c.bold(c.green("Luna"))} ${c.dim(`[${session.current_stage}]`)}:`);
      for (const block of lastResult.reply) {
        console.log(`  ${block}`);
      }
      console.log();

    } catch (err) {
      console.log(c.red(`\nErro: ${err.message}\n`));
      if (debug) console.error(err);
    }
  }

  rl.close();
  console.log(c.dim("\nSaindo...\n"));
}

main().catch(err => {
  console.error("\nErro fatal:", err.message);
  process.exit(1);
});