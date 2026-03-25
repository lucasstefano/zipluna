const CONFIG = Object.freeze({TEST_ORIGINS: new Set(["simulator", "multi-teste", "react_simulator_ai_vs_ai"])});
 
export function isTestOrigin(origin) {
  return CONFIG.TEST_ORIGINS.has(origin);
}
 
