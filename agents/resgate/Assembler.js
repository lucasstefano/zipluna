/**
 * PATCH para Assembler.js — V3.8
 *
 * MUDANÇA: Adiciona suporte a few-shot examples.
 * Apenas dois pontos de mudança no arquivo original:
 *
 *  1. Adicionar "fewShotBlock = null" na assinatura de assemble()
 *  2. Injetar fewShotBlock logo antes do [DATA_HORA_ATUAL]
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DIFF 1 — Assinatura de assemble() — adicionar parâmetro fewShotBlock
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * ANTES:
 *   export function assemble({
 *     persona,
 *     ...
 *     incomingMessageType= "text",
 *   }) {
 *
 * DEPOIS:
 *   export function assemble({
 *     persona,
 *     ...
 *     incomingMessageType= "text",
 *     fewShotBlock       = null,       // ← NOVO
 *   }) {
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DIFF 2 — Dentro de assemble(), antes do bloco DATA_HORA_ATUAL
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * ANTES:
 *   const agora = new Date();
 *   ...
 *   sections.push(`[DATA_HORA_ATUAL]\nHoje é dia ${dataFormatada}...`);
 *
 * DEPOIS:
 *   // ── Few-shot examples (apenas se feature flag ativo) ──────────────────
 *   if (fewShotBlock) sections.push(fewShotBlock);
 *
 *   const agora = new Date();
 *   ...
 *   sections.push(`[DATA_HORA_ATUAL]\nHoje é dia ${dataFormatada}...`);
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Abaixo o arquivo COMPLETO com os dois patches aplicados:
 * ─────────────────────────────────────────────────────────────────────────────
 */

function formatSite(website) {
  if (website === "N/A") return "não tem site";
  if (typeof website === "string" && website) return `site: ${website}`;
  if (website && typeof website === "object") {
    if (website.tem_site === false) return "não tem site";
    if (website.url) return `site: ${website.url}`;
    if (website.tem_site === true) return "tem site (URL não informada)";
  }
  return null;
}

function formatDataResgate(dataRaw) {
  if (!dataRaw) return null;
  try {
    const d = dataRaw?.toDate ? dataRaw.toDate() : new Date(dataRaw);
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return String(dataRaw);
  }
}

function buildQualificacaoList(data) {
  const fragments = [];

  if (data.imobiliaria_ou_corretor) {
    const tipo = Array.isArray(data.imobiliaria_ou_corretor)
      ? data.imobiliaria_ou_corretor.join(", ")
      : data.imobiliaria_ou_corretor;
    const qtd = data.quantidade_de_usuarios ? ` (com ${data.quantidade_de_usuarios} usuários)` : "";
    fragments.push(`Tipo de Lead: ${tipo.toLowerCase()}${qtd}`);
  } else if (data.quantidade_de_usuarios) {
    fragments.push(`Quantidade de Usuários: ${data.quantidade_de_usuarios}`);
  }

  if (data.qual_sistema_voce_usa) {
    const label = data.crm_em_uso && data.crm_em_uso !== data.qual_sistema_voce_usa
      ? `${data.qual_sistema_voce_usa} (${data.crm_em_uso})`
      : data.qual_sistema_voce_usa;
    fragments.push(`Usa atualmente: ${label}`);
  }

  if (data.dores_principais)
    fragments.push(`Principal dor: ${data.dores_principais}`);

  if (data.qual_o_desejo_do_cliente_crm_ou_site)
    fragments.push(`Sobre CRM e/ou Site: quer ${data.qual_o_desejo_do_cliente_crm_ou_site}`);

  if (data.fora_crm_e_ou_site_o_cliente_precisa_de)
    fragments.push(`Também precisa de: ${data.fora_crm_e_ou_site_o_cliente_precisa_de}`);

  if (data.timeline)
    fragments.push(`Timeline: ${data.timeline}`);

  if (data.possui_creci)
    fragments.push(`TEM CRECI: ${data.possui_creci}`);

  if (data.possui_dominio)
    fragments.push(`TEM DOMÍNIO: ${data.possui_dominio}`);

  if (data.possui_logo_identidade_visual)
    fragments.push(`TEM LOGO/ID VISUAL: ${data.possui_logo_identidade_visual}`);

  const siteStr = formatSite(data.website);
  if (siteStr) fragments.push(`Site: ${siteStr}`);

  return fragments;
}

function buildDadosRDBlock(dadosRD, dadosConversa, resgateContext, dadosContato) {
  if (!dadosRD || Object.keys(dadosRD).length === 0) return null;

  const rdFiltrado = {};
  const SKIP_KEYS = new Set(["dados_contato"]);
  for (const key of Object.keys(dadosRD)) {
    if (SKIP_KEYS.has(key)) continue;
    const convVal = dadosConversa?.[key];
    if (convVal === undefined || convVal === null || convVal === "") rdFiltrado[key] = dadosRD[key];
  }

  const items = [];

  let contactLine = [];
  const nome = dadosContato?.nome || "Não informado";
  contactLine.push(`Nome: ${nome}`);
  if (resgateContext?.tp_atual) contactLine.push(`Tentativas de contato: ${resgateContext.tp_atual}`);
  items.push(contactLine.join(" | "));

  items.push(...buildQualificacaoList(rdFiltrado));

  const dataStr = formatDataResgate(rdFiltrado.data_entrada_resgate);
  if (dataStr) items.push(`Entrou em resgate em: ${dataStr}`);
  if (rdFiltrado.historico_resumo) items.push(`Histórico: ${rdFiltrado.historico_resumo}`);

  return `[DADOS_RD] (Histórico antigo do CRM)\n${items.join("\n")}`;
}

function buildDadosConversaBlock(dadosConversa) {
  if (!dadosConversa || Object.keys(dadosConversa).length === 0) return null;

  const items = [];
  const contato = dadosConversa.dados_contato || {};

  let contactLine = [];
  if (contato.telefone) contactLine.push(`Tel: ${contato.telefone}`);
  if (contato.email)    contactLine.push(`Email: ${contato.email}`);
  if (contactLine.length > 0) items.push(contactLine.join(" | "));

  items.push(...buildQualificacaoList(dadosConversa));

  if (items.length === 0) return null;

  return `[DADOS_CONVERSA] (O que o lead falou AGORA)\n${items.join("\n")}`;
}

const FIELD_LABELS = {
  dores_principais:                              "dor/cenário principal",
  imobiliaria_ou_corretor:                       "tipo (imobiliária ou corretor autônomo)",
  quantidade_de_usuarios:                        "quantidade de usuários",
  website:                                       "site/URL",
  timeline:                                      "timeline de implementação",
};

function buildCamposFaltantesBlock(camposFaltantes) {
  if (!camposFaltantes || camposFaltantes.length === 0) return null;
  const labels = camposFaltantes
    .map((f) => FIELD_LABELS[f] || f)
    .join(", ");
  return (
    `[CAMPOS_FALTANTES] — Dados que AINDA precisam ser coletados nesta conversa:\n` +
    `${labels}\n\n` +
    `Pergunte UM por vez, de forma natural e consultiva.\n` +
    `Quando todos estiverem coletados (ou o lead recusar), pergunte a DIREÇÃO: ` +
    `"Quer tirar alguma dúvida sobre o Midas ou prefere que eu te passe pro consultor?"`
  );
}

const DESFECHO_LABELS = {
  sucesso:              "O lead aceitou ser reconectado ao consultor (finalização positiva).",
  desistencia:          "O lead desistiu / não tinha mais interesse.",
  snooze_reagendado:    "O lead pediu para ser contatado no futuro (snooze agendado).",
  snooze_longo_perda:   "O lead pediu snooze longo (> 6 meses) — deal foi marcado como perdido.",
  desqualificacao:      "O atendimento foi encerrado por comportamento inadequado.",
};

function buildDesfechoAnteriorBlock(desfechoAnterior) {
  if (!desfechoAnterior) return null;
  const tipo  = desfechoAnterior.tipo || "desconhecido";
  const label = DESFECHO_LABELS[tipo] || `Desfecho: ${tipo}`;
  return `[DESFECHO_ANTERIOR] — Como a conversa anterior terminou:\n${label}`;
}

function pushInjections(sections, { decision, strikesCount, injectionPrompts, signalToInjection }) {
  const signals = decision?.signals || {};

  if (strikesCount >= 3 && injectionPrompts?.STRIKE_WARNING) {
    sections.push(injectionPrompts.STRIKE_WARNING);
  }

  if (signalToInjection) {
    for (const [signal, injection] of Object.entries(signalToInjection)) {
      if (signals[signal] && injection) sections.push(injection);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORT PRINCIPAL — com fewShotBlock adicionado (PATCH V3.8)
// ─────────────────────────────────────────────────────────────────────────────
export function assemble({
  persona,
  stagePrompts,
  injectionPrompts   = {},
  signalToInjection  = {},
  consultorStages    = new Set(),
  currentStage,
  dadosRD            = {},
  dadosConversa      = {},
  dadosContato       = {},
  resgateContext     = null,
  decision           = {},
  ragContext         = "",
  strikesCount       = 0,
  camposFaltantes    = [],
  STAGE_AB           = "",
  incomingMessageType= "text",
  fewShotBlock       = null,           // ← NOVO: bloco pré-montado pelo orchestrator
}) {
  const stage    = currentStage || "ABERTURA";
  const sections = [];

  if (persona?.CORE) sections.push(persona.CORE);

  const conversaBlock = buildDadosConversaBlock(dadosConversa);
  if (conversaBlock) sections.push(conversaBlock);

  const rdBlock = buildDadosRDBlock(dadosRD, dadosConversa, resgateContext, dadosContato);
  if (rdBlock) sections.push(rdBlock);

  pushInjections(sections, { decision, strikesCount, injectionPrompts, signalToInjection });

  const siteCrmDetected = dadosConversa?.site_crm_detected || null;
  if (siteCrmDetected) {
    sections.push(
      `[INSTRUÇÃO ESPECIAL - SITE]\n` +
      `Através do site do lead, detectamos que ele provavelmente utiliza o CRM: "${siteCrmDetected}".\n` +
      `OBRIGATÓRIO: Faça uma pergunta natural para confirmar o CRM ATUAL. ` +
      `Ex.: "Vi que no seu site parece que você usa ${siteCrmDetected}, está correto?"\n`
    );
  }

  sections.push(`[FLUXO: ${stage}]`);
  const stagePrompt = stagePrompts?.[stage];
  if (stagePrompt) sections.push(stagePrompt);

  if (stage === "APROFUNDAMENTO" && STAGE_AB) {
    sections.push(STAGE_AB);
  }

  if (stage === "QUALIFICACAO" || stage === "EXPLORACAO" || stage === "OBJECAO") {
    const camposBlock = buildCamposFaltantesBlock(camposFaltantes);
    if (camposBlock) sections.push(camposBlock);
  }

  if (consultorStages.has(stage) && resgateContext?.rd_responsavel) {
    console.log(resgateContext.rd_responsavel)
    sections.push(`[CONSULTOR]\nNome: ${resgateContext.rd_responsavel}`);
  }

  if (incomingMessageType === "audio" || incomingMessageType === true) {
    const audio = `
    INSTRUÇÕES DE FORMATO (MODO ÁUDIO DO WHATSAPP):
    O cliente enviou uma mensagem de áudio. Responda gerando um texto que será convertido em VOZ.

    REGRAS ESTRITAS:
    - ZERO EMOJIS.
    - ZERO FORMATAÇÃO (sem negrito, listas, bullet points).
    - ZERO LINKS OU CÓDIGOS.
    - PONTUAÇÃO RESPIRATÓRIA: use vírgulas e reticências (...) frequentemente.
    - PALAVRAS DE TRANSIÇÃO: "Olha...", "Entendi...", "Puxa...", "Sabe...", "Então...".
    - TAMANHO: breve e direto. Ninguém gosta de áudios longos.
    - PROIBIDO quebras de linha (\\n). Texto contínuo.
    - SEPARADOR DE BALÕES: "##" — máximo 1 separador (2 balões no total).
    - PROIBIDO: "Entendi", "Compreendo", "Faz sentido", "Perfeito".
    `.trim();
    sections.push(audio);
  } else {
    if (persona?.RULES) sections.push(persona.RULES);
  }

  if (decision?.plano_rag?.length > 0) {
    if (!ragContext) {
      sections.push(`[RAG_CONTEXT]: INFORMAÇÃO NÃO LOCALIZADA.`);
    } else {
      sections.push(`[RAG_CONTEXT]:\n${ragContext}`);
    }
  }

  // ── Few-shot examples (injetado após RAG, antes de DATA_HORA) ─────────────
  // fewShotBlock é montado pelo orchestrator via buildFewShotBlock()
  // e só é não-null quando ENABLE_FEW_SHOT=true e há exemplos relevantes
  if (fewShotBlock) sections.push(fewShotBlock);

  const agora = new Date();
  const dataFormatada = agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const horaFormatada = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  sections.push(`[DATA_HORA_ATUAL]\nHoje é dia ${dataFormatada} e agora são ${horaFormatada}.`);

  return sections.filter(Boolean).join("\n\n");
}