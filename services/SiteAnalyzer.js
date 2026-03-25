// modules/SiteAnalyzer.js
import { ai } from "../config/environment.js";

const SEARCH_MODEL = "gemini-2.5-flash"; 

// ==========================================
// 1. UTILITÁRIO DE NORMALIZAÇÃO DE URL
// ==========================================
/**
 * Garante que a entrada seja uma URL válida (com protocolo e sem espaços)
 * Ex: "site.com.br" -> "https://www.site.com.br/"
 */
function normalizeURL(rawUrl) {
    if (!rawUrl) return null;
    
    let url = rawUrl.trim().toLowerCase();
    
    // Se não tiver protocolo, adiciona https://
    if (!/^https?:\/\//i.test(url)) {
        url = `https://${url}`;
    }

    try {
        const urlObj = new URL(url);
        
        // Se não tiver "www." e não for um subdomínio específico, tenta padronizar (opcional)
        // Note: Muitos sites modernos não usam mais www, então o fetch funciona com ou sem.
        // Mas o código abaixo garante que a URL seja uma string válida.
        return urlObj.toString();
    } catch (e) {
        console.error(`[URL_ERROR] Formato de URL inválido: ${rawUrl}`);
        return null;
    }
}

// ==========================================
// 2. DICIONÁRIO DE ASSINATURAS (FOOTPRINTS)
// ==========================================
const crmSignatures = [
  { name: "Kenlo", pattern: /(kenlo\.io|ingaia\.com\.br|inGaia)/i },
  { name: "Vista Software", pattern: /(vista\s*software|vistacrm|api-vista)/i },
  { name: "Jetimob", pattern: /(jetimob\.com|powered by jetimob)/i },
  { name: "Arbo", pattern: /(arbo\s*imóveis|arbo\.work)/i },
  { name: "Union Softwares", pattern: /union\s*softwares/i },
  { name: "Universal Software", pattern: /universal\s*software/i },
  { name: "Faisca", pattern: /faisca\.io/i },
  { name: "RD Station", pattern: /rdstation/i },
  { name: "HubSpot", pattern: /hs-scripts\.com|hubspot/i },
  { name: "Midas CRM", pattern: /(midas\s*crm|midasweb|sistema\s*midas)/i }
];

// ==========================================
// 3. FUNÇÃO DE BUSCA RÁPIDA (HTML SCRAPING)
// ==========================================
async function analyzeHTMLFast(url) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout

    const response = await fetch(url, { 
        signal: controller.signal,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36'
        }
    });
    
    clearTimeout(timeoutId);

    if (!response.ok) {
        console.warn(`[HTML_SCAN] Erro HTTP ${response.status} em ${url}`);
        return null;
    }

    const htmlText = await response.text();

    for (const signature of crmSignatures) {
      if (signature.pattern.test(htmlText)) {
        return signature.name;
      }
    }

    return null;
  } catch (error) {
    console.warn(`[HTML_SCAN] Falha (bloqueio ou offline): ${error.message}`);
    return null;
  }
}

// ==========================================
// 4. FUNÇÃO DE BUSCA INTELIGENTE (GEMINI + GOOGLE)
// ==========================================
async function analyzeSiteWithGemini(url) {
  try {
    const prompt = `Use sua pesquisa do Google para identificar qual CRM ou plataforma de site imobiliário a empresa do site ${url} utiliza. 
Regras:
- Retorne APENAS o nome (Ex: Kenlo, Vista Software, Jetimob).
- Se não identificar, retorne APENAS: desconhecido.`;

    const config = {
      temperature: 0.1, 
      tools: [{ googleSearch: {} }], 
    };

    const response = await ai.models.generateContent({
      model: SEARCH_MODEL,
      contents: prompt,
      config: config,
    });

    const crmText = response.text?.trim() || "desconhecido";
    
    if (crmText.toLowerCase().includes("desconhecido")) {
        return { crm: null, confidence: "low" };
    }

    return {
      crm: crmText,
      confidence: "medium" 
    };

  } catch (error) {
    console.error(`[GEMINI_SCAN] Erro IA:`, error.message);
    return { crm: null, confidence: "low", error: error.message };
  }
}

// ==========================================
// 5. ORQUESTRADOR PRINCIPAL
// ==========================================
export async function analyzeSite(rawUrl) {
  // 1. Tenta formatar a URL. Se falhar, retorna o erro padronizado.
  let url;
  try {
    let clean = rawUrl.trim().toLowerCase();
    if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
    url = new URL(clean).toString();
  } catch (e) {
    return { crm: null, confidence: "none", method: "error", error: "Formato de URL inválido" };
  }

  // 2. Passo 1: Scraping (Rápido)
  const fastResult = await analyzeHTMLFast(url);
  if (fastResult) {
    return { 
      crm: fastResult, 
      confidence: "high", 
      method: "html_scraping", 
      url_final: url 
    };
  }

  // 3. Passo 2: IA Fallback (Lento)
  const aiResult = await analyzeSiteWithGemini(url);
  return {
    ...aiResult,
    method: "ai_search_fallback",
    url_final: url
  };
}