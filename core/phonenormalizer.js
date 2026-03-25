/**
 * core/phoneNormalizer.js  — v2
 *
 * PROBLEMA RESOLVIDO:
 *   RD Station salva telefones sem o 9 do celular (ex: 5561981201713 ou 556181201713).
 *   WhatsApp entrega userId/phone às vezes com 9 e às vezes sem.
 *   Isso causava falha no link entre deal do RD e sessão do WPP.
 *
 * SOLUÇÃO:
 *   canonicalPhone() normaliza QUALQUER formato para sempre 13 dígitos:
 *     55 + DDD (2 dígitos) + 9 (inserido se necessário) + 8 dígitos = 55XXYXXXXXXX
 *
 *   Exemplos:
 *     "5561981201713"  → "5561981201713"  (já canônico)
 *     "556181201713"   → "5561981201713"  (inseriu o 9)
 *     "61981201713"    → "5561981201713"  (adicionou 55)
 *     "6181201713"     → "5561981201713"  (adicionou 55 + inseriu 9)
 *     "+55 (61) 9812-01713" → "5561981201713"
 *
 * FUNÇÕES EXPORTADAS:
 *   canonicalPhone(raw)   → string | null   (NOVO — use este em todos os lugares)
 *   normalizePhone(raw)   → string | null   (alias retrocompatível de canonicalPhone)
 *   ensureBrazilCode(raw) → string | null   (alias retrocompatível de canonicalPhone)
 */

/**
 * Normaliza qualquer número de telefone brasileiro para o formato canônico de 13 dígitos:
 * 55 + DDD (2) + 9 + número (8) = "55XXYXXXXXXXX"
 *
 * Regras:
 *   1. Remove tudo que não é dígito.
 *   2. Remove o prefixo internacional "55" se presente.
 *   3. Com 10 dígitos restantes (DDD + 8): insere o "9" após o DDD.
 *   4. Com 11 dígitos restantes (DDD + 9 + 8): mantém.
 *   5. Qualquer outro tamanho → retorna null (número inválido).
 *
 * @param {string|number|null|undefined} raw
 * @returns {string|null}
 */
export function canonicalPhone(raw) {
  if (raw == null) return null;

  // 1. Só dígitos
  const digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;

  // 2. Remove prefixo "55" (código do Brasil)
  let local = digits;
  if (local.startsWith("55") && local.length > 11) {
    local = local.slice(2);
  }

  // 3. Precisa ter pelo menos 10 dígitos (DDD + 8)
  if (local.length < 10) return null;

  // 4. Se tiver 10 dígitos: DDD(2) + número(8) → insere 9 após o DDD
  if (local.length === 10) {
    const ddd  = local.slice(0, 2);
    const rest = local.slice(2);
    local = ddd + "9" + rest;
  }

  // 5. Se tiver 11 dígitos: já está no formato correto (DDD + 9 + 8)
  if (local.length !== 11) return null;

  return "55" + local;
}

/**
 * Alias retrocompatível — substitui a função antiga normalizePhone().
 * Mantido para não quebrar imports existentes.
 */
export const normalizePhone = canonicalPhone;

/**
 * Alias retrocompatível — substitui a função antiga ensureBrazilCode().
 * Mantido para não quebrar imports existentes.
 */
export const ensureBrazilCode = canonicalPhone;