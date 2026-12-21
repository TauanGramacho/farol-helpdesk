import { SQL } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DBOS } from "@dbos-inc/dbos-sdk";
import { Contas, Limitador, Sessoes, Verificacao } from "@codenity/auth";
import { conectarImmudb, iniciarMigracoes, type Conexao } from "@codenity/db";
import { Correio } from "@codenity/email";
import { criarApp } from "../src/app";
import type { Contexto } from "../src/contexto";
import { instalacao, passos } from "../src/migracoes";
import { configurarChamados, rodarRotinaAgora } from "../src/tarefas/chamados";
import { configurarEmails, filaEmails } from "../src/tarefas/email";

const env = process.env;
const disponivel = Boolean((env.IMMUDB_EXE || env.IMMUDB_URL) && env.DBOS_SYSTEM_DATABASE_URL);
const origem = "http://teste.local";
const enviados: { to: string; subject: string; text: string }[] = [];
let conexao: Conexao;
let pasta = "";
let app: ReturnType<typeof criarApp>;

function bancoDeTeste(url: string) {
  const u = new URL(url);
  u.pathname = "/" + (u.pathname.slice(1) || "dbos") + "_teste";
  return u.toString();
}

async function descartarSobras(url: string) {
  const sql = new SQL(url);
  try {
    await sql`update dbos.workflow_status set status = 'CANCELLED' where status in ('ENQUEUED', 'PENDING')`;
  } catch {
    return;
  } finally {
    await sql.close();
  }
}

type Navegador = ReturnType<typeof navegador>;

function navegador(ip = "10.0.0." + Math.floor(Math.random() * 200 + 1)) {
  const cookies = new Map<string, string>();
  return async (metodo: string, rota: string, dados?: unknown, extras: Record<string, string> = {}) => {
    const headers: Record<string, string> = { origin: origem, ...extras };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => k + "=" + v).join("; ");
    const formulario = dados instanceof FormData;
    if (dados !== undefined && !formulario) headers["content-type"] = "application/json";
    const body = dados === undefined ? undefined : formulario ? dados : JSON.stringify(dados);
    const r = await app(new Request(origem + "/api/" + rota, { method: metodo, headers, body }), ip);
    for (const c of r.headers.getSetCookie()) {
      const [nome = "", valor = ""] = c.split(";")[0]!.split("=");
      if (valor) cookies.set(nome, valor); else cookies.delete(nome);
    }
    const tipo = r.headers.get("content-type") ?? "";
    return { status: r.status, tipo, corpo: tipo.includes("json") ? await r.json().catch(() => null) as any : await r.arrayBuffer() as any };
  };
}

async function esperarEmail(para: string, assunto: string) {
  for (let i = 0; i < 100; i++) {
    const e = enviados.find(m => m.to === para && m.subject.includes(assunto));
    if (e) return e;
    await Bun.sleep(100);
  }
  throw new Error("E-mail não chegou: " + para + " " + assunto);
}

describe.skipIf(!disponivel)("API de ponta a ponta", () => {
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), "codenity-api-"));
    conexao = await conectarImmudb({ ...env, IMMUDB_PORTA_WEB: "8423", IMMUDB_PORTA_RPC: "3423" }, pasta);
    const { db } = conexao;
    await iniciarMigracoes(db, passos, instalacao());
    const contas = new Contas(db);
    await contas.prepararAdmin("admin@teste.local", "Senha-Admin-123!");
    const correio = new Correio({ host: "x", porta: 587, usuario: "", senha: "", remetente: "nao-responda@teste.local", nome: "Teste" },
      { sendMail: async (m: any) => { enviados.push(m); } });
    const ctx: Contexto = {
      db, contas, sessoes: new Sessoes(db, false), limitador: new Limitador(), verificacao: new Verificacao(db, false),
      arquivos: join(pasta, "arquivos"), origem, sistema: "Teste", email: true, correio,
    };
    configurarEmails(correio, ctx);
    configurarChamados(ctx);
    await descartarSobras(bancoDeTeste(env.DBOS_SYSTEM_DATABASE_URL!));
    DBOS.setConfig({ name: "codenity-teste", systemDatabaseUrl: bancoDeTeste(env.DBOS_SYSTEM_DATABASE_URL!), logLevel: "error" });
    await DBOS.launch();
    await DBOS.registerQueue(filaEmails, { workerConcurrency: 2 });
    await DBOS.registerQueue("ia", { workerConcurrency: 2 });
    app = criarApp(ctx);
  }, 60_000);

  afterAll(async () => {
    if (DBOS.isInitialized()) await DBOS.shutdown();
    await conexao?.parar();
    if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => {});
  });

  test("saúde e rotas desconhecidas", async () => {
    const n = navegador();
    expect((await n("GET", "saude")).status).toBe(200);
    expect((await n("GET", "nao-existe")).status).toBe(404);
    expect((await n("DELETE", "saude")).status).toBe(405);
  });

  test("login, sessão e logout", async () => {
    const n = navegador();
    expect((await n("GET", "sessao")).status).toBe(401);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "errada" })).status).toBe(401);
    const ok = await n("POST", "login", { email: "ADMIN@teste.local", senha: "Senha-Admin-123!" });
    expect(ok.status).toBe(200);
    expect(ok.corpo.senha).toBeUndefined();
    expect((await n("GET", "sessao")).corpo.perfil).toBe("administrador");
    await n("POST", "logout");
    expect((await n("GET", "sessao")).status).toBe(401);
  });

  test("bloqueia depois de muitas tentativas de senha", async () => {
    const n = navegador("10.9.9.9");
    for (let i = 0; i < 10; i++) await n("POST", "login", { email: "ninguem@teste.local", senha: "x" });
    expect((await n("POST", "login", { email: "ninguem@teste.local", senha: "x" })).status).toBe(429);
  });

  test("recusa escrita vinda de outro site (CSRF)", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { origin: "https://malicioso.example" })).status).toBe(403);
    expect((await n("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  test("valida a entrada e responde qual campo está errado", async () => {
    const n = navegador();
    expect((await n("POST", "login", { email: "nao-e-email", senha: "x" })).corpo.erro).toContain("email");
  });

  test("convite por e-mail (DBOS), criação da senha e perfis", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const criado = await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor" });
    expect(criado.status).toBe(201);
    expect(criado.corpo.convite).toBe(true);
    expect((await admin("POST", "usuarios", { email: "gestor@teste.local", nome: "De novo", perfil: "gestor" })).status).toBe(409);

    const email = await esperarEmail("gestor@teste.local", "Crie sua senha");
    const token = email.text.match(/redefinir#([a-f0-9]{64})/)?.[1];
    expect(token).toBeDefined();
    const g = navegador();
    expect((await g("POST", "senha/redefinir", { token, nova: "curta" })).status).toBe(400);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-123!" })).status).toBe(200);
    expect((await g("POST", "senha/redefinir", { token, nova: "Senha-Gestor-456!" })).status).toBe(400);
    expect((await g("POST", "login", { email: "gestor@teste.local", senha: "Senha-Gestor-123!" })).status).toBe(200);

    expect((await g("GET", "usuarios")).status).toBe(403);
    expect((await g("GET", "indicadores")).status).toBe(200);
    expect((await g("POST", "usuarios", { email: "x@teste.local", nome: "X", perfil: "administrador", senha: "Senha-Qualquer-123" })).status).toBe(403);
    expect((await g("GET", "auditoria")).status).toBe(403);

    expect((await admin("PUT", "usuarios/gestor@teste.local", { email: "gestor@teste.local", nome: "Gestora", perfil: "gestor", ativo: false })).status).toBe(200);
    expect((await g("GET", "sessao")).status).toBe(401);

    expect((await admin("PUT", "usuarios/admin@teste.local", { email: "admin@teste.local", nome: "Admin", perfil: "atendente" })).status).toBe(409);
  }, 30_000);

  test("senha definida pelo admin obriga a pessoa a trocar", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    await admin("POST", "usuarios", { email: "usuario@teste.local", nome: "Usuário", perfil: "atendente", senha: "Senha-Inicial-123" });
    const u = navegador();
    const entrou = await u("POST", "login", { email: "usuario@teste.local", senha: "Senha-Inicial-123" });
    expect(entrou.corpo.trocarSenha).toBe(true);
    expect((await u("GET", "catalogo")).status).toBe(403);
    expect((await u("PUT", "senha", { atual: "Senha-Inicial-123", nova: "Senha-Minha-1234" })).status).toBe(200);
    expect((await u("GET", "catalogo")).status).toBe(200);
    expect((await u("GET", "clientes")).status).toBe(403);
    expect((await u("POST", "clientes", { nome: "Não pode" })).status).toBe(403);
  });

  test("clientes: versão, conflito, arquivar e histórico", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Prefeitura Modelo", email: "contato@pm.gov.br" });
    expect(novo.status).toBe(201);
    const { id, versao } = novo.corpo;

    const editado = await admin("PUT", "clientes/" + id, { nome: "Prefeitura Modelo 2", versao });
    expect(editado.status).toBe(200);
    expect((await admin("PUT", "clientes/" + id, { nome: "Sobrescrevendo", versao })).status).toBe(409);

    expect((await admin("POST", "clientes/" + id + "/arquivar", { versao: editado.corpo.versao })).status).toBe(200);
    expect((await admin("GET", "clientes")).corpo.some((c: any) => c.id === id)).toBe(false);
    expect((await admin("GET", "clientes?arquivados=true")).corpo.some((c: any) => c.id === id)).toBe(true);

    const historico = await admin("GET", "clientes/" + id + "/historico");
    expect(historico.corpo.map((v: any) => v.valor.nome)).toEqual(["Prefeitura Modelo 2", "Prefeitura Modelo 2", "Prefeitura Modelo"]);
    expect((await admin("GET", "clientes/nao-e-uuid")).status).toBe(404);

    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.slice(0, 3).map((a: any) => a.acao)).toEqual(["arquivar cliente", "alterar cliente", "criar cliente"]);
  });

  test("verificação em duas etapas: política, código por e-mail e dispositivo confiável", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await admin("POST", "usuarios", { email: "gestora@teste.local", nome: "Gestora", perfil: "gestor", senha: "Senha-Gestora-123" })).status).toBe(201);
    const empresa = (await admin("POST", "clientes", { nome: "Empresa Comum" })).corpo.id;
    expect((await admin("POST", "usuarios", { email: "comum@teste.local", nome: "Comum", perfil: "solicitante", cliente: empresa, senha: "Senha-Comum-1234" })).status).toBe(201);
    expect((await admin("PUT", "seguranca", { duasEtapas: "equipe" })).status).toBe(200);

    expect((await navegador()("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" })).corpo.email).toBe("comum@teste.local");

    const g = navegador();
    const desafio = await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" });
    expect(desafio.corpo).toMatchObject({ duasEtapas: true, destino: "ge•••@teste.local" });
    expect((await g("GET", "sessao")).status).toBe(401);
    const email = await esperarEmail("gestora@teste.local", "Código de acesso");
    const codigo = email.subject.match(/(\d{6})$/)![1]!;
    expect(email.text).toContain(codigo);
    const errado = codigo === "000000" ? "111111" : "000000";
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo: errado })).corpo.erro).toContain("incorreto");
    const certo = await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo, confiar: true });
    expect(certo.status).toBe(200);
    expect((await g("GET", "sessao")).corpo.email).toBe("gestora@teste.local");
    expect((await g("POST", "login/codigo", { desafio: desafio.corpo.desafio, codigo })).status).toBe(400);

    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-123" })).corpo.email).toBe("gestora@teste.local");
    expect((await g("PUT", "senha", { atual: "Senha-Gestora-123", nova: "Senha-Gestora-456" })).status).toBe(200);
    await g("POST", "logout");
    expect((await g("POST", "login", { email: "gestora@teste.local", senha: "Senha-Gestora-456" })).corpo.duasEtapas).toBe(true);

    const conta = await admin("GET", "conta/duas-etapas");
    expect(conta.corpo).toEqual({ disponivel: true, exigida: true, ativa: true });

    expect((await admin("PUT", "seguranca", { duasEtapas: "desligada" })).status).toBe(200);
    const c = navegador();
    await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-1234" });
    expect((await c("PUT", "senha", { atual: "Senha-Comum-1234", nova: "Senha-Comum-5678" })).status).toBe(200);
    expect((await c("PUT", "conta/duas-etapas", { ativo: true })).corpo).toEqual({ disponivel: true, exigida: false, ativa: true });
    await c("POST", "logout");
    expect((await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.duasEtapas).toBe(true);
    const d2 = (await c("POST", "login", { email: "comum@teste.local", senha: "Senha-Comum-5678" })).corpo.desafio;
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(200);
    expect((await c("POST", "login/reenviar", { desafio: d2 })).status).toBe(429);

    expect((await c("GET", "seguranca")).status).toBe(401);
    const auditoria = await admin("GET", "auditoria");
    expect(auditoria.corpo.some((a: any) => a.acao === "verificação em duas etapas")).toBe(true);
    expect(auditoria.corpo.some((a: any) => a.acao === "duas etapas" && a.por === "comum@teste.local")).toBe(true);
  });

  test("marca do cliente: título, cor, logo e tela de entrada pública", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const novo = await admin("POST", "clientes", { nome: "Cliente Marca", titulo: "Suporte da Marca", frase: "Tudo num lugar só.", cor: "#123456" });
    expect(novo.status).toBe(201);
    const { id } = novo.corpo;
    expect((await admin("POST", "clientes", { nome: "Cor errada", cor: "azul" })).status).toBe(400);

    const anonimo = navegador();
    expect((await anonimo("GET", "marca/" + id)).corpo).toEqual({ id, nome: "Cliente Marca", titulo: "Suporte da Marca", frase: "Tudo num lugar só.", cor: "#123456", logo: false });
    expect((await anonimo("GET", "marca/" + id + "/logo")).status).toBe(404);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const falso = new FormData();
    falso.set("logo", new File([new TextEncoder().encode("<svg/>")], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", falso)).status).toBe(400);
    const certo = new FormData();
    certo.set("logo", new File([png], "logo.png", { type: "image/png" }));
    expect((await admin("POST", "clientes/" + id + "/logo", certo)).corpo.logo).toBe("png");
    expect((await anonimo("GET", "marca/" + id)).corpo.logo).toBe(true);
    const imagem = await anonimo("GET", "marca/" + id + "/logo");
    expect(imagem.tipo).toBe("image/png");
    expect(new Uint8Array(imagem.corpo)).toEqual(png);

    const atual = (await admin("GET", "clientes/" + id)).corpo;
    expect((await admin("PUT", "clientes/" + id, { nome: "Cliente Marca 2", versao: atual.versao })).corpo.logo).toBe("png");
    expect((await admin("POST", "clientes/" + id + "/logo", new FormData())).corpo.logo).toBeUndefined();
    expect((await anonimo("GET", "marca/" + id)).corpo.logo).toBe(false);

    const versao = (await admin("GET", "clientes/" + id)).corpo.versao;
    await admin("POST", "clientes/" + id + "/arquivar", { versao });
    expect((await anonimo("GET", "marca/" + id)).status).toBe(404);
  });

  test("minha conta: link para trocar a senha por e-mail", async () => {
    const u = navegador();
    await u("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    expect((await u("POST", "senha/link")).status).toBe(200);
    const email = await esperarEmail("admin@teste.local", "Redefinir senha");
    expect(email.text).toContain(origem + "/redefinir#");
  });

  test("help desk de ponta a ponta: perfis, abertura, atendimento, cópia, anexos e avaliação", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const pm = (await admin("POST", "clientes", { nome: "Prefeitura Exemplo", projetos: ["Saúde", "Educação"] })).corpo;
    expect(pm.sigla).toBe("PE");
    const ix = (await admin("POST", "clientes", { nome: "Indústria X", sigla: "IX" })).corpo;
    expect((await admin("POST", "clientes", { nome: "Outra", sigla: "PE" })).status).toBe(409);
    const equipes = await admin("GET", "configuracoes");
    expect((await admin("PUT", "configuracoes/equipes", { valor: [{ id: "n1", nome: "Nível 1" }, { id: "sistemas", nome: "Sistemas" }], versao: equipes.corpo.equipes.versao })).status).toBe(200);

    const S0 = "Senha-Inicial-2026", S1 = "Senha-Nova-2026!!";
    const pessoas: [string, string, Record<string, unknown>][] = [
      ["sol1@pm.test", "solicitante", { cliente: pm.id }], ["sol2@pm.test", "solicitante", { cliente: pm.id }], ["externo@ix.test", "solicitante", { cliente: ix.id }],
      ["atend1@farol.test", "atendente", { equipes: ["n1", "sistemas"] }], ["atend2@farol.test", "atendente", { equipes: ["n1"], clientes: [ix.id] }],
      ["chefe@farol.test", "gestor", { equipes: ["n1"] }],
    ];
    expect((await admin("POST", "usuarios", { email: "sem@pm.test", nome: "Sem cliente", perfil: "solicitante", senha: S0 })).status).toBe(400);
    expect((await admin("POST", "usuarios", { email: "x@farol.test", nome: "X", perfil: "atendente", equipes: ["nao-existe"], senha: S0 })).status).toBe(400);
    const s: Record<string, Navegador> = {};
    for (const [email, perfil, extra] of pessoas) {
      expect((await admin("POST", "usuarios", { email, nome: email.split("@")[0], setor: "Teste", perfil, senha: S0, ...extra })).status).toBe(201);
      const n = navegador();
      await n("POST", "login", { email, senha: S0 });
      expect((await n("PUT", "senha", { atual: S0, nova: S1 })).status).toBe(200);
      s[email.split("@")[0]!] = n;
    }
    const { sol1, sol2, externo, atend1, atend2, chefe } = s as Record<string, Navegador>;

    const catM = (await sol1!("GET", "catalogo")).corpo;
    expect(catM.clientes.map((c: any) => c.id)).toEqual([pm.id]);
    expect(catM.clientes[0].projetos).toEqual(["Saúde", "Educação"]);
    expect(catM.pessoas.every((p: any) => p.cliente === pm.id && p.perfil === "solicitante")).toBe(true);
    expect((await sol1!("POST", "chamados", { assunto: "x", descricao: "y", projeto: "Outro" })).status).toBe(400);
    const sug = await sol1!("POST", "chamados/sugestoes", { assunto: "Sistema fora do ar", descricao: "ninguém entra" });
    expect(sug.corpo.categoria).toBe("sistema");
    expect(sug.corpo.urgencia).toBe("Crítica");

    const c1 = (await sol1!("POST", "chamados", { urgenciaDeclarada: "Crítica", assunto: "Sistema de agendamento fora do ar",
      descricao: "Ninguém da unidade consegue acessar o agendamento desde as 8h. Atendimento ao público parado.", projeto: "Saúde", servico: "Agendamento" }));
    expect(c1.status).toBe(201);
    expect(c1.corpo.numero).toBe("PE-001");
    expect(c1.corpo.urgenciaDetectada).toBeUndefined();
    expect(c1.corpo.prioridade).toBeUndefined();
    expect(c1.corpo.historico.some((h: any) => h.interno)).toBe(false);
    expect(Boolean(c1.corpo.tipo && c1.corpo.categoria && c1.corpo.subcategoria)).toBe(true);
    const id1 = c1.corpo.id;
    const visto = (await atend1!("GET", "chamados/" + id1)).corpo;
    expect(visto.prioridade).toBe("Crítica");
    expect(visto.urgenciaDetectada.origem).toBe("regras");
    expect(visto.urgenciaDeclarada).toBe("Crítica");
    expect(visto.sla.primeiro.limite).toBe(30);
    expect(["atend1@farol.test", "atend2@farol.test"]).toContain(visto.responsavel);
    expect(JSON.stringify(visto.historico)).not.toMatch(/groq|jev/i);
    await esperarEmail("sol1@pm.test", "PE-001 · Chamado aberto");
    await esperarEmail(visto.responsavel, "PE-001 · Chamado atribuído");

    const c2 = (await sol1!("POST", "chamados", { urgenciaDeclarada: "Baixa", tipo: "Bug", assunto: "Botão de imprimir desalinhado",
      descricao: "O botão imprimir fica por cima do texto no relatório de vacinas.", projeto: "Saúde" })).corpo;
    expect(c2.tipo).toBe("Bug");
    expect(c2.numero).toBe("PE-002");
    const c3 = (await externo!("POST", "chamados", { urgenciaDeclarada: "Média", assunto: "Dúvida sobre exportar planilha", descricao: "Como exporto a lista de pedidos?" })).corpo;
    expect(c3.numero).toBe("IX-001");
    expect((await atend1!("GET", "chamados/" + c3.id)).corpo.responsavel).toBe("atend2@farol.test");

    expect((await atend1!("POST", "chamados", { assunto: "Ligação", descricao: "Cliente ligou." })).status).toBe(400);
    const emNome = await atend1!("POST", "chamados", { solicitante: "sol2@pm.test", assunto: "Ligação: impressão travada", descricao: "Cliente ligou informando que a impressão travou.", projeto: "Educação" });
    expect(emNome.status).toBe(201);
    expect(emNome.corpo.solicitante).toBe("sol2@pm.test");
    expect((await sol1!("POST", "chamados", { solicitante: "sol2@pm.test", assunto: "x", descricao: "y", projeto: "Saúde" })).status).toBe(403);

    expect((await externo!("GET", "chamados/" + id1)).status).toBe(404);
    expect((await sol2!("GET", "chamados/" + id1)).status).toBe(404);
    expect((await externo!("POST", "chamados/" + id1 + "/mensagens", { texto: "oi" })).status).toBe(404);
    expect((await sol1!("GET", "chamados")).corpo.map((c: any) => c.numero).sort()).toEqual(["PE-001", "PE-002"]);
    expect((await sol1!("PATCH", "chamados/" + id1 + "/campo", { campo: "estado", valor: "Resolvido", versao: visto.versao })).status).toBe(403);

    expect((await admin("POST", "respostas", { titulo: "Estamos verificando", texto: "Olá! Já estamos verificando e retornamos em breve.", atalho: "verificando" })).status).toBe(201);
    expect((await chefe!("POST", "respostas", { titulo: "Outra", texto: "Texto", atalho: "verificando" })).status).toBe(409);
    expect((await atend1!("GET", "respostas")).corpo.some((r: any) => r.atalho === "verificando")).toBe(true);
    expect((await sol1!("GET", "respostas")).status).toBe(403);
    expect((await atend1!("POST", "respostas", { titulo: "x", texto: "y", atalho: "xy" })).status).toBe(403);

    const resposta = await atend1!("POST", "chamados/" + id1 + "/mensagens", { texto: "Olá! Já estamos verificando e retornamos em breve." });
    expect(resposta.status).toBe(201);
    expect(resposta.corpo.estado).toBe("Em atendimento");
    expect(resposta.corpo.primeiroEm).toBeDefined();
    await esperarEmail("sol1@pm.test", "PE-001 · Nova mensagem");

    let atual = (await atend1!("GET", "chamados/" + id1)).corpo;
    const campo = async (c: string, valor: unknown) => {
      const r = await atend1!("PATCH", "chamados/" + id1 + "/campo", { campo: c, valor, versao: atual.versao });
      if (r.status === 200) atual = r.corpo;
      return r;
    };
    const antiga = atual.versao;
    expect((await campo("prioridade", "Alta")).corpo.ajustada).toBe(true);
    expect((await atend1!("PATCH", "chamados/" + id1 + "/campo", { campo: "prioridade", valor: "Baixa", versao: antiga })).status).toBe(409);
    expect((await campo("categoria", "dados")).corpo.subcategoria).toBe("Correção de dados");
    expect((await campo("categoria", "nao-existe")).status).toBe(400);
    expect((await campo("duplicado", c2.id)).corpo.duplicado).toBe(c2.id);
    expect((await campo("duplicado", "")).status).toBe(200);
    expect((await campo("equipe", "sistemas")).corpo.equipe).toBe("sistemas");
    expect((await campo("responsavel", "sol1@pm.test")).status).toBe(400);
    const outro = atual.responsavel === "atend2@farol.test" ? "atend1@farol.test" : "atend2@farol.test";
    expect((await campo("responsavel", outro)).corpo.responsavel).toBe(outro);
    expect((await campo("projeto", "Inexistente")).status).toBe(400);
    expect((await campo("estado", "Encerrado")).status).toBe(409);

    expect((await atend1!("PUT", "chamados/" + id1 + "/copia", { emCopia: ["externo@ix.test"], versao: atual.versao })).status).toBe(400);
    const cop = await sol1!("PUT", "chamados/" + id1 + "/copia", { emCopia: ["sol2@pm.test"], versao: atual.versao });
    expect(cop.status).toBe(200);
    expect((await sol2!("GET", "chamados/" + id1)).status).toBe(200);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const f = new FormData();
    f.set("dados", JSON.stringify({ texto: "Segue o print." }));
    f.append("arquivo", new File([png], "print.png", { type: "image/png" }));
    const comAnexo = await sol1!("POST", "chamados/" + id1 + "/mensagens", f);
    expect(comAnexo.status).toBe(201);
    const anexo = comAnexo.corpo.anexos[0];
    expect(comAnexo.corpo.historico.at(-1).anexos).toEqual([anexo.id]);
    const falso = new FormData();
    falso.append("arquivo", new File([new TextEncoder().encode("<script>")], "print.png"));
    expect((await sol1!("POST", "chamados/" + id1 + "/mensagens", falso)).status).toBe(400);
    const exe = new FormData();
    exe.append("arquivo", new File([new Uint8Array([77, 90])], "virus.exe"));
    expect((await sol1!("POST", "chamados/" + id1 + "/mensagens", exe)).status).toBe(400);
    const baixado = await atend1!("GET", "chamados/" + id1 + "/anexos/" + anexo.id);
    expect(baixado.tipo).toBe("application/octet-stream");
    expect(new Uint8Array(baixado.corpo)).toEqual(png);
    expect((await atend1!("GET", "chamados/" + id1 + "/anexos/" + anexo.id + "?ver=1")).tipo).toBe("image/png");
    expect((await externo!("GET", "chamados/" + id1 + "/anexos/" + anexo.id)).status).toBe(404);

    atual = (await atend1!("GET", "chamados/" + id1)).corpo;
    const resolvido = await campo("estado", "Resolvido");
    expect(resolvido.corpo.estado).toBe("Resolvido");
    const daSol = (await sol1!("GET", "chamados/" + id1)).corpo;
    expect(daSol.historico.some((h: any) => h.acao === "Mensagem automática")).toBe(true);
    expect(daSol.historico.every((h: any) => !h.interno)).toBe(true);
    expect(daSol.urgenciaDetectada).toBeUndefined();
    expect((await sol2!("POST", "chamados/" + id1 + "/confirmar", { versao: daSol.versao })).status).toBe(403);
    expect((await sol1!("POST", "chamados/" + id1 + "/avaliar", { nota: 4 })).status).toBe(409);
    const confirmado = await sol1!("POST", "chamados/" + id1 + "/confirmar", { versao: daSol.versao });
    expect(confirmado.corpo.estado).toBe("Encerrado");
    expect(confirmado.corpo.podeAvaliar).toBe(true);
    expect((await sol1!("POST", "chamados/" + id1 + "/mensagens", { texto: "mais uma" })).status).toBe(409);
    expect((await sol1!("POST", "chamados/" + id1 + "/avaliar", { nota: 6 })).status).toBe(400);
    expect((await sol1!("POST", "chamados/" + id1 + "/avaliar", { nota: 4, comentario: "Rápido." })).status).toBe(200);
    expect((await sol1!("POST", "chamados/" + id1 + "/avaliar", { nota: 5 })).status).toBe(409);
    expect((await sol1!("GET", "chamados")).corpo.some((c: any) => c.id === id1)).toBe(false);
    expect((await sol1!("GET", "chamados?lista=concluidos")).corpo.some((c: any) => c.id === id1)).toBe(true);
    expect((await atend1!("GET", "chamados?lista=concluidos")).corpo.some((c: any) => c.id === id1 && c.estado === "Encerrado")).toBe(true);

    const reaberto = await sol1!("POST", "chamados/" + id1 + "/reabrir", { motivo: "Voltou a acontecer." });
    expect(reaberto.corpo.estado).toBe("Em atendimento");
    expect(reaberto.corpo.reaberturas).toBe(1);

    expect((await admin("POST", "artigos", { titulo: "Como exportar planilhas", texto: "Menu Relatórios > Exportar.", palavras: "exportar planilha", cliente: ix.id })).status).toBe(201);
    expect((await chefe!("POST", "artigos", { titulo: "Como trocar a senha", texto: "Minha conta > Senha.", palavras: "senha" })).status).toBe(201);
    expect((await chefe!("POST", "artigos", { titulo: "Rascunho interno", texto: "Ainda não.", publicado: false })).status).toBe(201);
    expect((await atend1!("POST", "artigos", { titulo: "x", texto: "y" })).status).toBe(403);
    const artM = (await sol1!("GET", "artigos")).corpo.map((a: any) => a.titulo), artA = (await externo!("GET", "artigos")).corpo.map((a: any) => a.titulo);
    expect(artM).toEqual(["Como trocar a senha"]);
    expect(artA).toEqual(["Como exportar planilhas", "Como trocar a senha"]);
    expect((await chefe!("GET", "artigos")).corpo.length).toBe(3);
    expect((await externo!("POST", "chamados/sugestoes", { assunto: "Exportar planilha", descricao: "Como exportar a planilha de pedidos?" })).corpo.artigos[0].titulo).toBe("Como exportar planilhas");

    const config = (await admin("GET", "configuracoes")).corpo;
    expect((await chefe!("PUT", "configuracoes/sla", { valor: [], versao: config.sla.versao })).status).toBe(403);
    expect((await admin("PUT", "configuracoes/sla", { valor: [...config.sla.valor.filter((p: any) => p.prioridade !== "Baixa"),
      { id: "baixa", cliente: "", projeto: "", prioridade: "Baixa", primeiro: 240, resolucao: null, util: true }], versao: config.sla.versao })).status).toBe(200);
    expect((await admin("PUT", "configuracoes/horario", { valor: { inicio: "08:00", fim: "18:00", dias: [1, 2, 3, 4, 5], feriados: ["2026-12-25"] }, versao: config.horario.versao })).status).toBe(200);
    expect((await admin("PUT", "configuracoes/horario", { valor: { inicio: "18:00", fim: "08:00", dias: [1], feriados: [] }, versao: "" })).status).toBe(400);
    const mensagens = { ...config.mensagens.valor, abertura: { ...config.mensagens.valor.abertura, minutos: 10 } };
    expect((await chefe!("PUT", "configuracoes/mensagens", { valor: mensagens, versao: config.mensagens.versao })).status).toBe(200);
    expect((await chefe!("PUT", "configuracoes/mensagens", { valor: mensagens, versao: config.mensagens.versao })).status).toBe(409);
    expect((await atend1!("GET", "configuracoes")).status).toBe(403);

    expect((await admin("PUT", "configuracoes/distribuicao", { valor: { automatica: true, regras: [{ cliente: ix.id, urgencia: "", responsavel: "sol1@pm.test" }] }, versao: config.distribuicao.versao })).status).toBe(400);
    expect((await admin("PUT", "configuracoes/distribuicao", { valor: { automatica: true, regras: [{ cliente: pm.id, urgencia: "Baixa", responsavel: "chefe@farol.test" }] }, versao: config.distribuicao.versao })).status).toBe(200);
    const c5 = (await sol1!("POST", "chamados", { urgenciaDeclarada: "Baixa", assunto: "Sugestão de melhoria", descricao: "Gostaria de uma sugestão de cor na tela.", projeto: "Educação" })).corpo;
    expect((await admin("GET", "chamados/" + c5.id)).corpo.responsavel).toBe("chefe@farol.test");

    const ind = await chefe!("GET", "indicadores?cliente=" + pm.id);
    expect(ind.status).toBe(200);
    expect(ind.corpo.total).toBe(4);
    expect(ind.corpo.avaliacao).toBe(4);
    expect((await chefe!("GET", "indicadores?de=data-ruim")).status).toBe(400);
    const csv = await chefe!("GET", "indicadores/exportar");
    expect(csv.tipo).toContain("text/csv");
    expect(new TextDecoder().decode(csv.corpo)).toContain("PE-001");
    expect((await atend1!("GET", "indicadores")).status).toBe(403);
    expect((await chefe!("POST", "usuarios", { email: "y@x.test", nome: "y", perfil: "solicitante", cliente: ix.id, senha: S0 })).status).toBe(403);

    const busca = await admin("GET", "auditoria?busca=PE-001");
    expect(busca.corpo.length).toBeGreaterThan(0);
    expect(busca.corpo.every((a: any) => JSON.stringify(a).includes("PE-001"))).toBe(true);
    expect(JSON.stringify((await admin("GET", "auditoria")).corpo)).not.toContain("$argon2");

    const notas = (await atend1!("GET", "notificacoes")).corpo;
    expect(notas.length).toBeGreaterThan(0);
    expect((await atend1!("POST", "notificacoes/lidas", {})).corpo.lidas).toBe(notas.filter((n: any) => !n.lida).length);
    expect((await atend1!("GET", "notificacoes")).corpo.every((n: any) => n.lida)).toBe(true);
  }, 60_000);

  test("rotina: mensagem de abertura, prazo estourado, encerramento sem resposta e arquivamento", async () => {
    const admin = navegador();
    await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
    const cli = (await admin("POST", "clientes", { nome: "Rotina Ltda" })).corpo;
    await admin("POST", "usuarios", { email: "rot@rotina.test", nome: "Pessoa Rotina", perfil: "solicitante", cliente: cli.id, senha: "Senha-Rotina-0001" });
    const r = navegador();
    await r("POST", "login", { email: "rot@rotina.test", senha: "Senha-Rotina-0001" });
    await r("PUT", "senha", { atual: "Senha-Rotina-0001", nova: "Senha-Rotina-0002" });
    const c = (await r("POST", "chamados", { urgenciaDeclarada: "Crítica", assunto: "Servidor fora do ar", descricao: "Produção parada, ninguém consegue entrar." })).corpo;
    expect(c.numero).toMatch(/^[A-Z0-9]{2,6}-001$/);

    const umaHora = new Date(Date.now() + 60 * 60_000);
    await rodarRotinaAgora(umaHora);
    const depois = (await admin("GET", "chamados/" + c.id)).corpo;
    expect(depois.historico.filter((h: any) => h.acao === "Mensagem automática").length).toBe(1);
    expect(depois.historico.at(-1).texto).toContain(c.numero);
    expect((await admin("GET", "notificacoes")).corpo.some((n: any) => n.numero === c.numero && n.texto.includes("primeiro atendimento"))).toBe(true);
    await esperarEmail("admin@teste.local", c.numero + " · Prazo de primeiro atendimento estourado");
    await rodarRotinaAgora(new Date(Date.now() + 2 * 60 * 60_000));
    expect((await admin("GET", "chamados/" + c.id)).corpo.historico.filter((h: any) => h.acao === "Mensagem automática").length).toBe(1);

    const atual = (await admin("GET", "chamados/" + c.id)).corpo;
    expect((await admin("PATCH", "chamados/" + c.id + "/campo", { campo: "estado", valor: "Resolvido", versao: atual.versao })).status).toBe(200);
    await rodarRotinaAgora(new Date(Date.now() + 14.5 * 86_400_000));
    expect((await r("GET", "chamados/" + c.id)).corpo.historico.at(-1).texto).toContain("aguarda sua confirmação");
    await esperarEmail("rot@rotina.test", c.numero + " · Aguardando sua confirmação");
    await rodarRotinaAgora(new Date(Date.now() + 16 * 86_400_000));
    const encerrado = (await r("GET", "chamados/" + c.id)).corpo;
    expect(encerrado.estado).toBe("Encerrado");
    await esperarEmail("rot@rotina.test", c.numero + " · Avalie o atendimento");
    await rodarRotinaAgora(new Date(Date.now() + 50 * 86_400_000));
    const arquivado = (await r("GET", "chamados/" + c.id)).corpo;
    expect(arquivado.arquivado).toBe(true);
    expect((await r("POST", "chamados/" + c.id + "/reabrir", { motivo: "x" })).status).toBe(409);
    expect((await r("POST", "chamados/" + c.id + "/avaliar", { nota: 5 })).status).toBe(409);
  }, 60_000);

  test("urgência pela IA (opcional) revisa a classificação sem citar o fornecedor", async () => {
    const falso = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: async req => {
      expect(req.headers.get("authorization")).toBe("Bearer chave-de-teste");
      return Response.json({ choices: [{ message: { content: JSON.stringify({ urgencia: "Crítica", tipo: "Incidente", categoria: "integracao", subcategoria: "API", confianca: 0.91 }) } }] });
    } });
    process.env.GROQ_API_KEY = "chave-de-teste";
    process.env.GROQ_URL = "http://127.0.0.1:" + falso.port;
    try {
      const admin = navegador();
      await admin("POST", "login", { email: "admin@teste.local", senha: "Senha-Admin-123!" });
      const cli = (await admin("POST", "clientes", { nome: "IA Teste" })).corpo;
      await admin("POST", "usuarios", { email: "ia@ia.test", nome: "Pessoa IA", perfil: "solicitante", cliente: cli.id, senha: "Senha-IaTeste-001" });
      const u = navegador();
      await u("POST", "login", { email: "ia@ia.test", senha: "Senha-IaTeste-001" });
      await u("PUT", "senha", { atual: "Senha-IaTeste-001", nova: "Senha-IaTeste-002" });
      const c = (await u("POST", "chamados", { assunto: "Notas não chegam", descricao: "As notas param de sincronizar com o outro sistema." })).corpo;
      let visto: any;
      for (let i = 0; i < 100; i++) {
        visto = (await admin("GET", "chamados/" + c.id)).corpo;
        if (visto.urgenciaDetectada.origem === "ia") break;
        await Bun.sleep(100);
      }
      expect(visto.urgenciaDetectada).toEqual({ nivel: "Crítica", origem: "ia", confianca: 0.91 });
      expect(visto.categoria).toBe("integracao");
      expect(visto.subcategoria).toBe("API");
      expect(JSON.stringify(visto.historico)).not.toMatch(/groq/i);
      expect((await u("GET", "chamados/" + c.id)).corpo.historico.some((h: any) => h.acao === "Classificação")).toBe(false);
    } finally {
      delete process.env.GROQ_API_KEY;
      delete process.env.GROQ_URL;
      await falso.stop(true);
    }
  }, 30_000);
});
