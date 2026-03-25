export const MODELS = Object.freeze({
    DECISION:  process.env.GEMINI_DECISION_MODEL  || "gemini-3.1-flash-lite-preview",
    RESPONSE:  process.env.GEMINI_RESPONSE_MODEL  || "gemini-2.5-flash",
    EMBEDDING: process.env.GEMINI_EMBEDDING  ||"text-embedding-004", 
});