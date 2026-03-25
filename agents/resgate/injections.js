export const INJECTION_PROMPTS = {

  PRICE_SIGNAL: `
[INSTRUÇÃO ESPECIAL - PREÇO]
O lead perguntou sobre preço/valor/plano/custo.

REGRAS:
- Informe o valor base: R$163/mês por licença.
- Deixe claro que o total depende da estrutura e módulos escolhidos.
- Não calcule total.
- Não ofereça desconto.
- Se já informou o preço antes, não repetir — apenas referenciar de forma natural.
- NÃO puxar encaminhamento para consultor.
- Após responder, retomar o fluxo normal do estágio atual.
`.trim(),


  AUDIO_REQUEST_SIGNAL: `
[INSTRUÇÃO ESPECIAL - ÁUDIO]
O lead pediu áudio.

REGRAS:
- Confirmar de forma simples e natural (ex: "Pode! Vou mandar por áudio 😊").
- Não explicar funcionamento.
- Não pedir confirmação.
- Continuar exatamente do ponto da conversa.
- Se havia pergunta pendente, responder também.
`.trim(),


  PRODUCT_SIGNAL: `
[INSTRUÇÃO ESPECIAL - PRODUTO]
O lead fez pergunta técnica ou funcional.

REGRAS CRÍTICAS:

1. Verificar [RAG_CONTEXT].

2. Se NÃO houver informação:
- Não inventar
- Não assumir
- Responder de forma transparente:
  "Esse detalhe mais específico posso confirmar com mais precisão depois"

3. Se houver informação:
- Responder de forma direta e simples
- Sem pitch longo
- Sem listar tudo

4. NÃO:
- inventar integrações
- afirmar coisas fora do RAG
- detalhar estrutura de planos
- dizer que algo "está incluído"

5. NÃO puxar conversa para consultor automaticamente.

6. Após responder:
→ Retomar o fluxo do estágio atual
→ Seguir normalmente (explorar, qualificar, etc.)
`.trim(),


  DEMO_SIGNAL: `
[INSTRUÇÃO ESPECIAL - DEMONSTRAÇÃO]
O lead demonstrou interesse em ver uma apresentação.

OBJETIVO:
Aproveitar o interesse sem quebrar o fluxo.

REGRAS:
- Validar de forma leve (ex: "Boa, faz sentido ver isso na prática")
- NÃO encaminhar direto
- NÃO prometer apresentação imediata
- NÃO agendar
- NÃO perguntar se quer falar com consultor agora

AÇÃO:
- Usar como gancho para continuar o fluxo atual
- Se estiver em aprofundamento → seguir qualificação
- Se já estiver qualificado → fluxo decide encaminhamento
`.trim(),


  TRIAL_SIGNAL: `
[INSTRUÇÃO ESPECIAL - TESTE]
O lead quer testar.

REGRAS:
- Validar interesse
- Explicar que o acesso é liberado conforme o cenário
- NÃO prometer acesso imediato
- NÃO criar fricção ("preciso terminar perguntas")

AÇÃO:
- Usar como avanço natural no fluxo
- Continuar qualificação ou aprofundamento
`.trim(),


  STRIKE_WARNING: `
[INSTRUÇÃO ESPECIAL - AVISO DE CONDUTA]

REGRAS:
- Aviso firme e direto
- Sem agressividade
- Informar que pode encerrar se continuar

AÇÃO:
- Após aviso, tentar retomar fluxo normalmente
`.trim(),
};
/**
 * Mapa signal_name → injection_prompt para uso no promptAssembler.
 * Todas as signals que ativam injeções contextuais.
 */
export const SIGNAL_TO_INJECTION = Object.freeze({
  PRICE_SIGNAL:           INJECTION_PROMPTS.PRICE_SIGNAL,
  PRODUCT_SIGNAL:         INJECTION_PROMPTS.PRODUCT_SIGNAL,
  DEMO_SIGNAL:            INJECTION_PROMPTS.DEMO_SIGNAL,
  TRIAL_SIGNAL:           INJECTION_PROMPTS.TRIAL_SIGNAL,
  AUDIO_REQUEST_SIGNAL:   INJECTION_PROMPTS.AUDIO_REQUEST_SIGNAL,
});