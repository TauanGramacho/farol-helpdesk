import { DBOS, type ScheduledWorkflowFn } from "@dbos-inc/dbos-sdk";
import { auditar, Conflito, type Escrita } from "@codenity/db";
import type { Mensagem } from "@codenity/email";
import { calcularSla, concluido, preencher, prioridadeDe, textoDeteccao, type Chamado, type Pessoa } from "@codenity/shared";
import type { Contexto } from "../contexto";
import { automatica, chaveChamado, emailChamado, evento, lerConfig, lerConfigs, notificar, prefixoChamado, sistema } from "../helpdesk";
import { classificarComIa, RecusaIa } from "../ia";
import { agendarEmail } from "./email";

let ctx: Contexto | undefined;
export const configurarChamados = (c: Contexto) => { ctx = c; };

const dia = 86_400_000;
export type ResultadoRotina = { abertura: number; lembretes: number; encerrados: number; arquivados: number; alertas: number; emails: number };

export async function verificarChamados(c: Contexto, instante: number) {
  const config = await lerConfigs(c);
  const { mensagens, prazos } = config;
  const pessoas = (await c.contas.listar()).filter(p => p.ativo);
  const gestores = pessoas.filter(p => p.perfil === "gestor" || p.perfil === "administrador");
  const emails: Mensagem[] = [];
  const total: ResultadoRotina = { abertura: 0, lembretes: 0, encerrados: 0, arquivados: 0, alertas: 0, emails: 0 };
  const em = new Date(instante).toISOString();
  for (const r of await c.db.listar<Chamado>(prefixoChamado)) {
    if (r.valor.arquivado) continue;
    const ch: Chamado = structuredClone(r.valor);
    const escritas: Escrita[] = [];
    const saida: Mensagem[] = [];
    const desde = (iso: string | undefined) => iso ? instante - Date.parse(iso) : -Infinity;
    if (mensagens.abertura.ativa && !ch.primeiroEm && !ch.reaberturas && !ch.automaticas.includes("abertura")
      && (ch.estado === "Aberto" || ch.estado === "Em triagem") && desde(ch.abertoEm) >= mensagens.abertura.minutos * 60_000) {
      ch.historico.push(automatica(preencher(mensagens.abertura.texto, ch), em));
      ch.automaticas.push("abertura");
      total.abertura++;
    }
    if (ch.estado === "Resolvido" && ch.resolvidoEm) {
      const marca = "lembrete:" + ch.resolvidoEm;
      if (desde(ch.resolvidoEm) >= prazos.encerrarDias * dia) {
        ch.estado = "Encerrado";
        ch.encerradoEm = em;
        ch.atualizadoEm = em;
        ch.historico.push(evento(sistema, "Status", "Resolvido → Encerrado (sem resposta em " + prazos.encerrarDias + " dias)", { em }));
        if (mensagens.encerramento.ativa) ch.historico.push(automatica(preencher(mensagens.encerramento.texto, ch), em));
        escritas.push(notificar(ch.solicitante, ch, "Chamado encerrado automaticamente", em));
        saida.push(pedidoAvaliacao(c, ch, prazos.avaliarDias));
        total.encerrados++;
      } else if (mensagens.lembrete.ativa && prazos.lembreteDias > 0 && !ch.automaticas.includes(marca)
        && desde(ch.resolvidoEm) >= (prazos.encerrarDias - prazos.lembreteDias) * dia) {
        const texto = preencher(mensagens.lembrete.texto, ch);
        ch.historico.push(automatica(texto, em));
        ch.automaticas.push(marca);
        saida.push(emailChamado(c, ch.solicitante, ch, "Aguardando sua confirmação", [texto]));
        total.lembretes++;
      }
    } else if (ch.estado === "Encerrado" && desde(ch.encerradoEm) >= prazos.arquivarDias * dia) {
      ch.arquivado = true;
      ch.historico.push(evento(sistema, "Arquivado", "Arquivado depois de " + prazos.arquivarDias + " dias encerrado", { em }));
      total.arquivados++;
    }
    if (!concluido(ch.estado)) {
      const sla = calcularSla(ch, config.sla, config.horario, instante);
      for (const [nome, prazo, rotulo] of [["primeiro", sla.primeiro, "primeiro atendimento"], ["resolucao", sla.resolucao, "resolução"]] as const) {
        if (prazo?.situacao !== "estourado" || ch.alertas.includes(nome)) continue;
        ch.alertas.push(nome);
        const texto = "Prazo de " + rotulo + " estourado";
        for (const g of gestores) {
          escritas.push(notificar(g.email, ch, texto, em));
          saida.push(emailChamado(c, g.email, ch, texto, ["O prazo de " + rotulo + " do chamado " + ch.numero + " passou do limite.",
            "Responsável: " + (pessoas.find(p => p.email === ch.responsavel)?.nome ?? "ninguém ainda") + "."]));
        }
        if (ch.responsavel && !gestores.some(g => g.email === ch.responsavel)) escritas.push(notificar(ch.responsavel, ch, texto, em));
        total.alertas++;
      }
    }
    if (JSON.stringify(ch) === JSON.stringify(r.valor)) continue;
    try {
      await c.db.gravar({ chave: r.chave, valor: ch, tx: r.tx }, ...escritas);
      emails.push(...saida);
    } catch (erro) {
      if (!(erro instanceof Conflito)) throw erro;
    }
  }
  total.emails = emails.length;
  return { total, emails };
}

export const pedidoAvaliacao = (c: Contexto, ch: Chamado, dias: number) => emailChamado(c, ch.solicitante, ch, "Avalie o atendimento", [
  "Seu chamado foi encerrado. Conte como foi o atendimento, de 1 a 5 estrelas.",
  "Você tem " + dias + " dias para avaliar. É rápido: abra o chamado e escolha as estrelas.",
]);

async function rodarRotina(quando: Date): Promise<ResultadoRotina> {
  const r = await DBOS.runStep(() => verificarChamados(ctx!, quando.getTime()), { name: "verificar" });
  for (const m of r.emails) await agendarEmail(m);
  return r.total;
}

const fluxoRotina = DBOS.registerWorkflow(rodarRotina, { name: "rotina-chamados" });
const fluxoAgendado: ScheduledWorkflowFn = DBOS.registerWorkflow(async (quando: Date, _contexto: unknown) => { await rodarRotina(quando); },
  { name: "rotina-chamados-agenda" });

export const agendarRotina = () => DBOS.applySchedules([{
  scheduleName: "rotina-chamados", workflowFn: fluxoAgendado, schedule: "* * * * *", cronTimezone: "America/Sao_Paulo",
}]);

export async function rodarRotinaAgora(quando = new Date()) {
  const tarefa = await DBOS.startWorkflow(fluxoRotina)(quando);
  return tarefa.getResult();
}

async function aplicarIa(c: Contexto, id: string) {
  const r = await c.db.obter<Chamado>(chaveChamado(id));
  if (!r) return "sem chamado";
  const categorias = (await lerConfig(c, "categorias")).valor;
  let resposta;
  try {
    resposta = await classificarComIa(r.valor.assunto, r.valor.descricao, categorias);
  } catch (erro) {
    if (erro instanceof RecusaIa) { console.error(erro.message); return "recusada"; }
    throw erro;
  }
  if (!resposta) return "desligada";
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const atual = tentativa ? await c.db.obter<Chamado>(chaveChamado(id)) : r;
    if (!atual) return "sem chamado";
    const ch: Chamado = structuredClone(atual.valor);
    const detectada = { nivel: resposta.urgencia, origem: "ia" as const, confianca: resposta.confianca };
    const linhas: string[] = [];
    if (!ch.ajustada) {
      ch.urgenciaDetectada = detectada;
      ch.prioridade = prioridadeDe(detectada.nivel, ch.urgenciaDeclarada);
      linhas.push("Urgência reavaliada: " + textoDeteccao(detectada) + (ch.urgenciaDeclarada ? " · informada: " + ch.urgenciaDeclarada : "") + " · prioridade " + ch.prioridade);
    }
    if (ch.certeza !== null && resposta.categoria) {
      ch.tipo = resposta.tipo;
      ch.categoria = resposta.categoria;
      ch.subcategoria = resposta.subcategoria;
      ch.certeza = resposta.confianca;
      linhas.push("Classificação revista: " + ch.tipo + " · " + (categorias.find(x => x.id === ch.categoria)?.nome ?? ch.categoria) + " · " + ch.subcategoria);
    }
    if (!linhas.length) return "sem mudança";
    ch.historico.push(evento(sistema as Pick<Pessoa, "nome" | "email" | "perfil">, "Classificação", linhas.join("\n"), { interno: true }));
    try {
      await c.db.gravar({ chave: atual.chave, valor: ch, tx: atual.tx }, auditar("sistema", "classificar chamado", ch.numero,
        { prioridade: atual.valor.prioridade, categoria: atual.valor.categoria }, { prioridade: ch.prioridade, categoria: ch.categoria }));
      return "aplicada";
    } catch (erro) {
      if (!(erro instanceof Conflito)) throw erro;
    }
  }
  return "conflito";
}

const fluxoIa = DBOS.registerWorkflow(async (id: string) => DBOS.runStep(() => aplicarIa(ctx!, id),
  { name: "classificar", retriesAllowed: true, intervalSeconds: 5, backoffRate: 3, maxAttempts: 4 }), { name: "classificar-chamado" });

export async function agendarIa(id: string) {
  if (!process.env.GROQ_API_KEY?.trim()) return undefined;
  return DBOS.startWorkflow(fluxoIa, { queueName: "ia" })(id);
}
