/**
 * core/validators.js
 *
 * Validação e normalização de dados de contato.
 * Funções PURAS — sem I/O.
 *
 * Extraído de: helpers.js + firebase.js (normalizePhone)
 */

// =============================================================================
// TELEFONE
// =============================================================================

export function isValidPhone(phone) {
  if (!phone) return false;
  const d = String(phone).replace(/\D/g, "");
  return d.length >= 10 && d.length <= 13;
}

export function validatePhoneStrict(phone) {
  if (!phone) return { valid: false, reason: "empty" };
  const digits = String(phone).replace(/\D/g, "");

  const local = digits.startsWith("55") && digits.length >= 12
    ? digits.slice(2)
    : digits;

  if (local.length < 10)  return { valid: false, reason: "too_short" };
  if (local.length > 11)  return { valid: false, reason: "too_long" };

  const ddd = Number(local.slice(0, 2));
  if (ddd < 11 || ddd > 99) return { valid: false, reason: "invalid_ddd" };

  const num = local.slice(2);
  if (num.length === 9 && num[0] !== "9") return { valid: false, reason: "mobile_must_start_with_9" };
  if (num.length === 8 && num[0] === "9") return { valid: false, reason: "mobile_incomplete" };
  if (num.length < 8)                     return { valid: false, reason: "number_too_short" };

  return { valid: true, reason: null };
}

export function normalizePhone(phone) {
  const check = validatePhoneStrict(phone);
  if (!check.valid) return null;
  const d = String(phone).replace(/\D/g, "");
  return d.startsWith("55") ? d : "55" + d;
}

// =============================================================================
// EMAIL
// =============================================================================

export function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}