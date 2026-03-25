/**
 * core/textUtils.js
 */

export function sanitizeObject(obj) {
  if (!obj || typeof obj !== "object") return {};
  const clean = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined || val === "") continue;
    if (typeof val === "object" && !Array.isArray(val)) {
      const sub = sanitizeObject(val);
      if (Object.keys(sub).length > 0) clean[key] = sub;
    } else {
      clean[key] = val;
    }
  }
  return clean;
}

export function getTemporalContext() {
  const h = new Date().getHours();
  if (h >= 6  && h < 12) return "morning";
  if (h >= 12 && h < 18) return "afternoon";
  if (h >= 18 && h < 22) return "evening";
  return "night";
}

export function isExplicitEnd(msg) {
  if (!msg) return false;
  return /\b(tchau|adeus|pode encerrar|finalizar|n[ãa]o quero mais|encerra|desisto|obrigad[oa] por tudo|at[ée] (logo|mais)|n[ãa]o (preciso|quero) (de )?nada|chega|parar)\b/i.test(msg);
}

export function isRude(msg) {
  if (!msg) return false;
  return /\b(vai (se )?f[ou]d|porra|caralho|merda|idiota|bosta|imbecil|cala a boca|vsf|vai tomar)\b/i.test(msg);
}

export function buildDadosRDFromEnrich(rd, resgateInfo) {
  const dados = {};

  // Campos com ID no RD — nomes canônicos alinhados ao RD Station
  const fields = [
    "imobiliaria_ou_corretor",
    "dores_principais",
    "qual_sistema_voce_usa",
    "crm_em_uso",                                    // campo option — novo
    "quantidade_de_usuarios",
    "website",
    "qual_o_desejo_do_cliente_crm_ou_site",
    "foi_indicacao",
    "possui_creci",
    "possui_dominio",
    "possui_logo_identidade_visual",                 // campo novo
    "possui_crm",
    "possui_site",
    "fora_crm_e_ou_site_o_cliente_precisa_de",       // renomeado
    // Campos só Firestore/anotação
    "timeline",
    "email",
    "telefone",
    "campanha",
    "midia",
    "fonte",
    "motivo_resgate",
    "rd_deal_id",
    "rd_responsavel",
  ];

  for (const f of fields) {
    if (rd[f]) dados[f] = rd[f];
  }

  // Compatibilidade retroativa: deal antigo pode ter o nome legado
  if (!dados.fora_crm_e_ou_site_o_cliente_precisa_de && rd.fora_crm_e_ou_site_o_cliente_tem_outro_desejo) {
    dados.fora_crm_e_ou_site_o_cliente_precisa_de = rd.fora_crm_e_ou_site_o_cliente_tem_outro_desejo;
  }

  const contact = {};
  if (resgateInfo.nome)    contact.nome     = resgateInfo.nome;
  if (rd.rd_contact_email) contact.email    = rd.rd_contact_email;
  if (rd.rd_contact_phone) contact.telefone = rd.rd_contact_phone;
  if (Object.keys(contact).length > 0) dados.dados_contato = contact;

  return dados;
}