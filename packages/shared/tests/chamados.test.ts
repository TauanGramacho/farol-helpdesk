import { describe, expect, test } from "bun:test";
import { calcularSla, classificar, configuracoesPadrao, detectarUrgencia, duracao, minutosEntre, preencher, prioridadeDe, siglaDe, transicoes, type Chamado } from "../src";

const horario = { inicio: "08:00", fim: "18:00", dias: [1, 2, 3, 4, 5], feriados: ["2026-12-25"] };
const em = (local: string) => Date.parse(local + "-03:00");

describe("regras do chamado", () => {
  test("prioridade cruza a urgência detectada com a informada", () => {
    expect(prioridadeDe("Alta")).toBe("Alta");
    expect(prioridadeDe("Baixa", "Crítica")).toBe("Alta");
    expect(prioridadeDe("Crítica", "Baixa")).toBe("Alta");
    expect(prioridadeDe("Crítica", "Crítica")).toBe("Crítica");
    expect(prioridadeDe("Média", "Baixa")).toBe("Média");
    expect(prioridadeDe("Baixa", "Baixa")).toBe("Baixa");
  });

  test("aberto pode ir direto para resolvido e encerrado só volta para atendimento", () => {
    expect(transicoes.Aberto).toContain("Resolvido");
    expect(transicoes.Encerrado).toEqual(["Em atendimento"]);
  });

  test("urgência e classificação pelas regras", () => {
    expect(detectarUrgencia("Erro 500", "Erro 500 ao emitir, afeta o faturamento").nivel).toBe("Crítica");
    expect(detectarUrgencia("Dúvida", "Como exporto a lista de pedidos?").nivel).toBe("Baixa");
    const c = classificar("Esqueci a senha", "Não consigo entrar, a senha não funciona", configuracoesPadrao.categorias);
    expect([c.categoria, c.subcategoria]).toEqual(["acesso", "Redefinição de senha"]);
    expect(classificar("Botão desalinhado", "O botão fica por cima do texto", configuracoesPadrao.categorias).tipo).toBe("Bug");
    expect(classificar("Dúvida", "Como exporto a planilha?", configuracoesPadrao.categorias).tipo).toBe("Dúvida");
  });

  test("minutos úteis respeitam expediente, fim de semana e feriado", () => {
    expect(minutosEntre(em("2026-12-14T07:00"), em("2026-12-14T09:30"), horario)).toBe(90);
    expect(minutosEntre(em("2026-12-18T17:00"), em("2026-12-21T09:00"), horario)).toBe(120);
    expect(minutosEntre(em("2026-12-24T17:00"), em("2026-12-28T08:30"), horario)).toBe(90);
    expect(minutosEntre(em("2026-12-14T07:00"), em("2026-12-14T09:30"), null)).toBe(150);
  });

  test("SLA marca atenção, estouro e cumprimento", () => {
    const base = { cliente: "c", projeto: "", prioridade: "Alta", estado: "Aberto", abertoEm: new Date(em("2026-12-14T09:00")).toISOString() } as Chamado;
    const politicas = [{ id: "a", cliente: "", projeto: "", prioridade: "Alta" as const, primeiro: 60, resolucao: 240, util: true }];
    expect(calcularSla(base, politicas, horario, em("2026-12-14T09:50")).primeiro?.situacao).toBe("atencao");
    expect(calcularSla(base, politicas, horario, em("2026-12-14T10:30")).primeiro?.situacao).toBe("estourado");
    const respondido = { ...base, primeiroEm: new Date(em("2026-12-14T09:20")).toISOString() };
    expect(calcularSla(respondido, politicas, horario, em("2026-12-14T15:00")).primeiro?.situacao).toBe("cumprido");
    expect(calcularSla({ ...base, prioridade: "Baixa" }, politicas, horario).politica).toBeNull();
    const doCliente = [...politicas, { ...politicas[0]!, id: "b", cliente: "c", primeiro: 15 }];
    expect(calcularSla(base, doCliente, horario).primeiro?.limite).toBe(15);
  });

  test("sigla, texto das mensagens e duração", () => {
    expect(siglaDe("Prefeitura Modelo", new Set())).toBe("PM");
    expect(siglaDe("Prefeitura Modelo", new Set(["PM"]))).toBe("PREF");
    expect(siglaDe("Indústria X", new Set())).toBe("INDU");
    expect(preencher("Olá, {nome}! {numero}", { nomeSolicitante: "Solicitante Modelo", numero: "PM-001", assunto: "x" })).toBe("Olá, Solicitante! PM-001");
    expect(duracao(45)).toBe("45 min");
    expect(duracao(90)).toBe("1 h 30 min");
    expect(duracao(60 * 26)).toBe("1 dia 2 h");
  });
});
