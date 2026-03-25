import { GoogleGenAI } from "@google/genai";

// Usa endpoint global — roteia para a região com mais capacidade disponível.
// Nunca fixe uma região aqui para evitar 429 por contenção localizada.
export const ai = new GoogleGenAI({
  vertexai: true,
  project:  process.env.GCP_PROJECT,
  location: process.env.GCP_LOCATION_MODEL || "us-central1",
});

export const CONFIG = Object.freeze({
  PROJECT_ID: process.env.GCP_PROJECT,
  LOCATION: process.env.GCP_LOCATION_MODEL || "us-central1", 
});