import { GoogleGenAI } from "@google/genai";

// Pega as variáveis que você definiu no --set-env-vars do gcloud
const projectId = process.env.GCP_PROJECT;
const location = process.env.GCP_LOCATION_MODEL || "us-central1";

// Log para debug no Cloud Run (ajuda MUITO a ver se as vars chegaram)
console.log(`[AI-INIT] Projeto: ${projectId} | Localização: ${location}`);

if (!projectId) {
  console.error("ERRO CRÍTICO: GCP_PROJECT não definido nas variáveis de ambiente!");
}

// Inicialização com as variáveis do ambiente
export const ai = new GoogleGenAI({
  vertexai: true,
  project: projectId,
  location: location, // Troquei "global" por "us-central1" (ou o que vier do env)
});

export const MODELS = Object.freeze({
  // Garanta que esses nomes de modelos existem no seu projeto Vertex AI
  DECISION:  process.env.GEMINI_DECISION_MODEL  || "gemini-1.5-flash", 
  RESPONSE:  process.env.GEMINI_RESPONSE_MODEL  || "gemini-1.5-pro",
  EMBEDDING: process.env.GEMINI_EMBEDDING       || "text-embedding-004", 
});