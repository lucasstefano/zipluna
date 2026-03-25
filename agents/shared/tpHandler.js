// Import messageStore instead of sessionStore to access saveModelMessage
import * as messageStore from "../../adapters/firebase/messageStore.js";
// Import getSessionRef only if you actually plan to use it later
// import { getSessionRef } from "../../adapters/firebase/sessionStore.js"; 

const TP_MESSAGES = {
    1: "Oi, Tudo bem? Vi que você se cadastrou para conhecer o Midas, mas não conseguimos falar depois. Vim aqui pelo Whatsapp para facilitar. Peguei você num momento corrido? 🤝",
    2: "Oi, tudo bem? Ainda tem interesse em conhecer o Midas? Estou aqui caso queira retomar 😊",
    3: "Oi! Vi que você tinha interesse no Midas CRM. Quer que eu te mostre rapidinho o que temos? 🚀",
    4: "Faz um tempinho que não nos falamos... Ainda posso te ajudar com o CRM? Fico à disposição!",
    5: "Oi! Seu projeto de CRM/site ainda está em andamento? Se quiser retomar, é só me chamar 🤝",
    6: "Oi! Passando para saber se faz sentido darmos uma olhada juntos na proposta. Posso te ajudar?",
};

// Tornamos a função async para podermos aguardar as operações no banco
export async function tpHandler({ resgateInfo, userId, origin }) {
    if (origin !== "whatsapp") {
        const tpAtual = resgateInfo.tp || 1;
        const getTPMsg = (tp) => TP_MESSAGES[tp] || `Oi! Passando aqui novamente (tentativa ${tp}). Ainda posso te ajudar? 🤝`;
        
        // Injetar mensagens fantasma dos TPs anteriores (enviados sem resposta)
        for (let tp = 1; tp < tpAtual; tp++) {
            // Await garante que as mensagens sejam salvas na ordem correta
            await messageStore.saveModelMessage(userId, origin, { 
                text: getTPMsg(tp) 
                // 'origin' removido daqui, pois saveModelMessage em messageStore.js já fixa origin: "model"
            });
        }
        
        // Corrigido: Usando 'tpAtual' ao invés de 'tp' para evitar ReferenceError
        await messageStore.saveModelMessage(userId, origin, { text: getTPMsg(tpAtual) });
    }
}