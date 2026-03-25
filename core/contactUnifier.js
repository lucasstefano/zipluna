/**
 * core/contactUnifier.js
 *
 * Unifica dados_contato aplicando regra de prioridade:
 *   conversa > RD Station > Firestore
 *
 * Função pura — sem I/O.
 *
 * Origem: trecho inline no stateEngine.js (seção "3b. Unificar dados_contato")
 */

/**
 * @param {Object} sources
 * @param {Object} sources.convContato  — dados da conversa atual (maior prioridade)
 * @param {Object} sources.rdContato    — dados do RD Station
 * @param {Object} sources.dbContato    — dados do Firestore (menor prioridade)
 * @returns {{ nome?: string, telefone?: string, email?: string }}
 */
export function unifyContact({ convContato = {}, rdContato = {}, dbContato = {} } = {}) {
  const result = {
    nome:     convContato.nome     || rdContato.nome     || dbContato.nome     || null,
    telefone: convContato.telefone || rdContato.telefone || dbContato.telefone || null,
    email:    convContato.email    || rdContato.email    || dbContato.email    || null,
  };

  // Limpar nulls — retorna objeto limpo
  if (!result.nome)     delete result.nome;
  if (!result.telefone) delete result.telefone;
  if (!result.email)    delete result.email;

  return result;
}