/**
 * services/dealHistorySummarizer.js
 */

import { generate as geminiGenerate } from "../adapters/gemini/generate.js";

/**
 * Gera o prompt de sistema com a data atualizada
 */
function getSystemPrompt() {
  const hoje = new Date().toLocaleDateString("pt-BR");
  return `
Você é um assistente de CRM especializado em síntese de dados. Sua tarefa é analisar o histórico de interações de um deal e gerar um resumo executivo.
Instruções Analíticas:
1. Analise as datas para calcular há quanto tempo o deal está parado em relação a hoje ${hoje}.
2. Diferencie tentativas de contato (aberturas de chat/ligações) de interações reais (respostas do lead).
3. Identifique o motivo de perda caso o status atual seja "Perdido".
Restrições de Formatação:
- Resumo em apenas 2 ou 3 frases curtas.
- Proibido usar negrito, itálico, emojis ou qualquer formatação Markdown.
- Texto puramente plano (plain text).
- Se o histórico estiver vazio ou irrelevante, responda exatamente: Sem histórico relevante disponível.
Conteúdo Obrigatório:
- Quantidade de tentativas de contato e canal utilizado.
- Confirmação se houve ou não resposta/interação do lead.
- Etapa atual, tempo de inatividade e motivo da perda (se aplicável).
Se o histórico estiver vazio ou sem informações relevantes, responda: "Sem histórico relevante disponível."`;
}

/**
 * Formata as activities brutas do RD em texto legível.
 */
function formatHistoryForPrompt(activities = [], dealMeta = {}) {
  const lines = [];

  // Metadados do deal (Contexto central)
  const meta = [
    dealMeta.nome_deal ? `Deal: ${dealMeta.nome_deal}` : "",
    dealMeta.deal_status ? `Status: ${dealMeta.deal_status}` : "",
    dealMeta.deal_stage ? `Etapa: ${dealMeta.deal_stage}` : "",
    dealMeta.lost_reason ? `Motivo Perda: ${dealMeta.lost_reason}` : "",
    dealMeta.last_activity ? `Ultima Atividade: ${dealMeta.last_activity}` : ""
  ].filter(Boolean);

  lines.push(...meta, "---");

  if (activities.length === 0) {
    lines.push("Nenhuma atividade registrada.");
  } else {
    // Pega as 20 mais recentes (geralmente suficiente para um resumo de 2 frases)
    const recent = activities.slice(0, 20);
    for (const act of recent) {
      const dateVal = act.date || act.created_at || act.done_at;
      let shortDate = "?";
      
      if (dateVal) {
        const d = new Date(dateVal);
        shortDate = !isNaN(d) ? d.toLocaleDateString("pt-BR") : "?";
      }

      const type = act.type || act.activity_type || "nota";
      const text = act.text || act.notes || act.title || "";
      lines.push(`[${shortDate}] (${type}) ${text}`.substring(0, 200));
    }
  }

  return lines.join("\n");
}

export async function summarizeDealHistory(activities = [], dealMeta = {}) {
  if (!activities?.length && !Object.keys(dealMeta).length) return "";

  const formattedHistory = formatHistoryForPrompt(activities, dealMeta);

  try {
    const summary = await geminiGenerate({
      userMessage: `Histórico para resumir:\n\n${formattedHistory}`,
      history: [],
      systemPrompt: getSystemPrompt(),
      temperature: 0.1, // Baixa temperatura para manter o padrão sem invenções
      maxTokens: 150,
      model: "gemini-2.5-flash-lite",
      isJson: false,
    });

    const result = String(summary || "").trim();
    
    // Se a IA retornar a frase de escape ou algo muito curto, limpamos
    if (result.includes("Sem histórico relevante") || result.length < 5) {
        return "";
    }

    return result;
  } catch (err) {
    console.error("[summarizer] Erro:", err?.message);
    return "";
  }
}