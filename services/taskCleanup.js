// services/taskCleanup.js
import { Firestore } from "@google-cloud/firestore";
import { CloudTasksClient } from "@google-cloud/tasks";
import { listarTarefas, concluirTarefa } from "../adapters/rdstation/dealSync.js";

const db = new Firestore();
const tasksClient = new CloudTasksClient();

const CONFIG = {
  GCP_PROJECT:  process.env.GCP_PROJECT,
  GCP_LOCATION: process.env.GCP_LOCATION, 
  TASKS_QUEUE:  process.env.GCP_QUEUE,   
  FIRESTORE_COLLECTION: process.env.FIRESTORE_COLLECTION,
};

// Pattern usado nas tarefas visuais do RD
const TASK_PATTERN = /^LUNA \| RESGATE\s*[-–]?\s*TP\d+/i;

export async function getState(dealId) {
  try {
    const doc = await db.collection(CONFIG.FIRESTORE_COLLECTION).doc(dealId).get();
    return doc.exists ? doc.data() : null;
  } catch (err) {
    console.warn(`[taskCleanup] Erro ao buscar estado: ${err.message}`);
    return null;
  }
}

export async function cancelCloudTask(taskName) {
  if (!taskName) return;
  try {
    await tasksClient.deleteTask({ name: taskName });
    console.log(`[taskCleanup] Cloud Task cancelada: ${taskName.split("/tasks/").pop()}`);
  } catch (err) {
    if (err.code === 5) {
      console.log(`[taskCleanup] Task já não existe: ${taskName.split("/tasks/").pop()}`);
    } else {
      console.warn(`[taskCleanup] Erro ao cancelar task: ${err.message}`);
    }
  }
}

export async function concludeRDTasks(dealId) {
  try {
    const tasks = await listarTarefas(dealId);
    const abertas = tasks.filter(t => TASK_PATTERN.test(t?.subject) && !t.done);
    for (const tarefa of abertas) {
      try {
        await concluirTarefa(tarefa.id);
        console.log(`[taskCleanup] Tarefa visual concluída: "${tarefa.subject}"`);
      } catch (err) {
        console.warn(`[taskCleanup] Erro ao concluir tarefa "${tarefa.subject}": ${err.message}`);
      }
    }
    if (abertas.length === 0) {
      console.log(`[taskCleanup] Nenhuma tarefa visual pendente para deal ${dealId}.`);
    }
  } catch (err) {
    console.warn(`[taskCleanup] Falha ao buscar tarefas visuais: ${err.message}`);
  }
}

export async function cancelAllPendingTasks(dealId) {
  if (!dealId) return;
  const state = await getState(dealId);
  if (state?.pendingTaskName) {
    await cancelCloudTask(state.pendingTaskName);
  }
  await concludeRDTasks(dealId);
}