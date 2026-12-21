import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { auditar, type Escrita, type Registro } from "@codenity/db";
import type { Mensagem } from "@codenity/email";
import {
  alteracaoCampo, avaliacao, calcularSla, classificar, concluido, copia, detectarUrgencia, interno, mensagem, novoChamado, parecidos, pesquisa,
  preencher, prioridadeDe, sugerirArtigos, textoDeteccao, transicoes, versao,
  type Anexo, type Artigo, type Catalogo, type Chamado, type ChamadoVisivel, type Cliente, type Configuracoes, type Pessoa, type Sugestao,
} from "@codenity/shared";
import { z } from "zod";
import type { Contexto } from "../contexto";
import {
  agora, automatica, chaveChamado, chaveCliente, chaveSequencia, emailChamado, evento, gravarChamado, lerConfig, lerConfigs, notificar,
  pastaAnexos, prefixoArtigo, prefixoChamado, prefixoCliente,
} from "../helpdesk";
import { corpo, exigir, Falha, json, rota } from "../http";
import { iaLigada } from "../ia";
import { agendarIa, pedidoAvaliacao } from "../tarefas/chamados";
import { agendarEmail } from "../tarefas/email";

const maxAnexo = 100 * 1024 * 1024;
const extensoes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", pdf: "application/pdf", txt: "text/plain",
  csv: "text/csv", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const assinaturas: Record<string, (b: Uint8Array) => boolean> = {
  png: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  jpg: b => b[0] === 0xff && b[1] === 0xd8,
  jpeg: b => b[0] === 0xff && b[1] === 0xd8,
  gif: b => String.fromCharCode(...b.slice(0, 4)) === "GIF8",
  webp: b => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  pdf: b => String.fromCharCode(...b.slice(0, 4)) === "%PDF",
  docx: b => b[0] === 0x50 && b[1] === 0x4b,
  xlsx: b => b[0] === 0x50 && b[1] === 0x4b,
  pptx: b => b[0] === 0x50 && b[1] === 0x4b,
};
const imagens = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export const podeVer = (eu: Pessoa, c: Chamado) =>
  interno(eu.perfil) || (Boolean(eu.cliente) && c.cliente === eu.cliente && (c.solicitante === eu.email || c.emCopia.includes(eu.email)));

const podeAvaliar = (c: Chamado, dias: number, instante = Date.now()) =>
  c.estado === "Encerrado" && !c.avaliacao && Boolean(c.encerradoEm) && instante - Date.parse(c.encerradoEm!) <= dias * 86_400_000;

function visivel(eu: Pessoa, r: Registro<Chamado>, config?: Pick<Configuracoes, "sla" | "horario" | "prazos">): ChamadoVisivel {
  const { alertas: _a, automaticas: _b, urgenciaDetectada, prioridade, ajustada, certeza, ...resto } = r.valor;
  const base = { ...resto, versao: r.tx };
  if (interno(eu.perfil)) return { ...base, urgenciaDetectada, prioridade, ajustada, certeza, ...(config && { sla: calcularSla(r.valor, config.sla, config.horario) }) };
  return { ...base, historico: r.valor.historico.filter(h => !h.interno), ...(config && { podeAvaliar: r.valor.solicitante === eu.email && podeAvaliar(r.valor, config.prazos.avaliarDias) }) };
}

async function buscar(ctx: Contexto, eu: Pessoa, id: string | undefined) {
  const r = id && z.uuid().safeParse(id).success ? await ctx.db.obter<Chamado>(chaveChamado(id)) : undefined;
  exigir(r && podeVer(eu, r.valor), 404, "Chamado não encontrado.");
  return r;
}

async function lerEntrada(req: Request) {
  const tipo = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (tipo.startsWith("multipart/form-data")) {
    exigir(Number(req.headers.get("content-length") ?? 0) <= maxAnexo * 1.05, 413, "Os anexos passam de 100 MB.");
    let form: FormData;
    try { form = await req.formData(); } catch { throw new Falha(400, "Formulário inválido."); }
    const bruto = form.get("dados");
    let dados: unknown = {};
    if (typeof bruto === "string" && bruto) {
      try { dados = JSON.parse(bruto); } catch { throw new Falha(400, "JSON inválido."); }
    }
    const arquivos = form.getAll("arquivo").filter((f): f is File => f instanceof File && f.size > 0);
    return { dados, arquivos };
  }
  return { dados: await corpo(req, z.unknown()), arquivos: [] as File[] };
}

function validar<T>(esquema: z.ZodType<T>, dados: unknown) {
  const r = esquema.safeParse(dados);
  if (!r.success) {
    const campo = r.error.issues[0]?.path.join(".");
    throw new Falha(400, campo ? "Revise o campo " + campo + "." : "Dados inválidos.");
  }
  return r.data;
}

async function conferirArquivos(arquivos: File[]) {
  exigir(arquivos.length <= 10, 400, "Envie até 10 arquivos por vez.");
  exigir(arquivos.reduce((s, f) => s + f.size, 0) <= maxAnexo, 413, "Os anexos passam de 100 MB.");
  for (const f of arquivos) {
    const ext = f.name.split(".").at(-1)?.toLowerCase() ?? "";
    exigir(extensoes[ext], 400, "Formato não aceito: " + f.name + ". Use imagem, PDF, texto, planilha, documento ou vídeo.");
    const inicio = new Uint8Array(await f.slice(0, 12).arrayBuffer());
    exigir(!assinaturas[ext] || assinaturas[ext](inicio), 400, "O conteúdo de " + f.name + " não confere com o formato.");
  }
}

async function guardarArquivos(ctx: Contexto, chamado: string, eu: Pessoa, arquivos: File[], em: string) {
  if (!arquivos.length) return [];
  await mkdir(pastaAnexos(ctx, chamado), { recursive: true });
  const lista: Anexo[] = [];
  for (const f of arquivos) {
    const ext = f.name.split(".").at(-1)!.toLowerCase();
    const id = crypto.randomUUID();
    await Bun.write(join(pastaAnexos(ctx, chamado), id), f);
    lista.push({ id, nome: f.name.replace(/[\\/\p{Cc}]/gu, "_").slice(0, 160), tipo: extensoes[ext]!, tamanho: f.size, em, por: eu.nome });
  }
  return lista;
}

const marcarPrimeiro = (c: Chamado, eu: Pessoa, em: string) => {
  if (c.primeiroEm) return;
  c.primeiroEm = em;
  c.historico.push(evento(eu, "Primeiro atendimento", "Primeira resposta da equipe", { em, interno: true }));
};

async function escolherResponsavel(ctx: Contexto, c: Chamado, config: Configuracoes, todos: Chamado[]) {
  const pessoas = (await ctx.contas.listar()).filter(p => p.ativo && interno(p.perfil));
  const regra = config.distribuicao.regras.find(r => (!r.cliente || r.cliente === c.cliente) && (!r.urgencia || r.urgencia === c.prioridade)
    && pessoas.some(p => p.email === r.responsavel));
  if (regra) return { pessoa: pessoas.find(p => p.email === regra.responsavel)!, motivo: "pela regra de distribuição" };
  if (!config.distribuicao.automatica) return undefined;
  const equipe = config.categorias.find(x => x.id === c.categoria)?.equipe ?? "";
  const atendentes = pessoas.filter(p => p.perfil === "atendente" && (!p.clientes?.length || p.clientes.includes(c.cliente)));
  const daEquipe = equipe ? atendentes.filter(p => p.equipes?.includes(equipe)) : atendentes;
  const candidatos = daEquipe.length ? daEquipe : atendentes;
  if (!candidatos.length) return undefined;
  const carga = (email: string) => todos.filter(x => x.responsavel === email && !concluido(x.estado) && !x.arquivado).length;
  const escolhido = candidatos.sort((a, b) => carga(a.email) - carga(b.email) || a.nome.localeCompare(b.nome))[0]!;
  return { pessoa: escolhido, motivo: "automaticamente" };
}

const gestoresAtivos = async (ctx: Contexto) => (await ctx.contas.listar()).filter(p => p.ativo && (p.perfil === "gestor" || p.perfil === "administrador"));

async function abrir(ctx: Contexto, eu: Pessoa, entrada: { dados: unknown; arquivos: File[] }) {
  const d = validar(novoChamado, entrada.dados);
  await conferirArquivos(entrada.arquivos);
  const equipe = interno(eu.perfil);
  let dono: Pessoa = eu;
  if (equipe) {
    exigir(d.solicitante, 400, "Escolha o solicitante do chamado.");
    const p = (await ctx.contas.porEmail(d.solicitante))?.valor;
    exigir(p?.ativo && p.perfil === "solicitante" && p.cliente, 400, "Escolha um solicitante ativo ligado a um cliente.");
    dono = p;
  } else {
    exigir(!d.solicitante || d.solicitante === eu.email, 403, "Você só pode abrir chamados em seu nome.");
    exigir(eu.cliente, 409, "Sua conta não está ligada a um cliente. Fale com o suporte.");
  }
  const cliente = (await ctx.db.obter<Cliente>(chaveCliente(dono.cliente!)))?.valor;
  exigir(cliente && !cliente.arquivado, 409, "O cliente deste solicitante não está ativo.");
  const projetos = cliente.projetos ?? [];
  if (projetos.length) exigir(projetos.includes(d.projeto), 400, "Escolha um dos projetos do cliente.");
  const config = await lerConfigs(ctx);
  const cat = d.categoria ? config.categorias.find(c => c.id === d.categoria) : undefined;
  exigir(!d.categoria || cat, 400, "Escolha uma categoria válida.");
  exigir(!d.subcategoria || cat?.subcategorias.includes(d.subcategoria), 400, "Escolha uma subcategoria válida.");
  const copias = await conferirCopias(ctx, cliente.id, d.emCopia.filter(e => e !== dono.email));
  const auto = classificar(d.assunto, d.descricao, config.categorias);
  const categoria = cat?.id ?? auto.categoria;
  const categoriaFinal = config.categorias.find(c => c.id === categoria);
  const subcategoria = d.subcategoria || (cat ? cat.subcategorias[0]! : auto.subcategoria);
  const completou = !d.tipo || !cat || !d.subcategoria;
  const detectada = detectarUrgencia(d.assunto, d.descricao);
  const declarada = d.urgenciaDeclarada || undefined;
  const em = agora();
  const sequencia = await ctx.db.obter<{ ultimo: number }>(chaveSequencia(cliente.id));
  const numero = (cliente.sigla || "CH") + "-" + String((sequencia?.valor.ultimo ?? 0) + 1).padStart(3, "0");
  const id = crypto.randomUUID();
  const anexos = await guardarArquivos(ctx, id, eu, entrada.arquivos, em);
  const c: Chamado = {
    id, numero, cliente: cliente.id, solicitante: dono.email, nomeSolicitante: dono.nome, abertoPor: eu.email, emCopia: copias,
    assunto: d.assunto, descricao: d.descricao, projeto: d.projeto, servico: d.servico,
    tipo: d.tipo || auto.tipo, categoria, subcategoria, certeza: completou ? auto.certeza : null,
    ...(declarada && { urgenciaDeclarada: declarada }), urgenciaDetectada: detectada, prioridade: prioridadeDe(detectada.nivel, declarada),
    estado: "Aberto", equipe: categoriaFinal?.equipe ?? "", responsavel: "", duplicado: "", abertoEm: em, atualizadoEm: em,
    reaberturas: 0, arquivado: false, automaticas: [], alertas: [], anexos,
    historico: [evento(eu, "Abertura", equipe ? "Chamado aberto pela equipe em nome de " + dono.nome : "Chamado aberto", { em, anexos: anexos.map(a => a.id) })],
  };
  c.historico.push(evento(eu, "Classificação", "Urgência detectada: " + textoDeteccao(detectada) + (declarada ? " · informada: " + declarada : "")
    + " · prioridade " + c.prioridade + (completou ? "\nTipo, categoria e subcategoria completados pelo sistema (" + Math.round(auto.certeza * 100) + "% de certeza)" : ""), { em, interno: true }));
  const todos = (await ctx.db.listar<Chamado>(prefixoChamado)).map(r => r.valor);
  const escolha = await escolherResponsavel(ctx, c, config, todos);
  const escritas: Escrita[] = [];
  const emails: Mensagem[] = [emailChamado(ctx, dono.email, c, "Chamado aberto", ["Recebemos seu chamado. O número dele é " + c.numero + "."])];
  if (escolha) {
    c.responsavel = escolha.pessoa.email;
    c.equipe ||= escolha.pessoa.equipes?.[0] ?? "";
    c.historico.push(evento(eu, "Responsável", "Encaminhado " + escolha.motivo + " para " + escolha.pessoa.nome, { em }));
    escritas.push(notificar(escolha.pessoa.email, c, "Chamado atribuído a você", em));
    if (escolha.pessoa.email !== eu.email) emails.push(emailChamado(ctx, escolha.pessoa.email, c, "Chamado atribuído", ["Um chamado novo foi atribuído a você.", "Solicitante: " + dono.nome + " (" + cliente.nome + ")."]));
  } else {
    for (const g of await gestoresAtivos(ctx)) escritas.push(notificar(g.email, c, "Chamado novo sem responsável", em));
  }
  if (equipe) escritas.push(notificar(dono.email, c, "Chamado aberto em seu nome", em));
  for (const e of copias) escritas.push(notificar(e, c, "Você está em cópia deste chamado", em));
  await ctx.db.gravar(
    { chave: chaveChamado(id), valor: c, tx: null },
    { chave: chaveSequencia(cliente.id), valor: { ultimo: (sequencia?.valor.ultimo ?? 0) + 1 }, tx: sequencia?.tx ?? null },
    auditar(eu.email, "abrir chamado", numero, undefined, { assunto: c.assunto, cliente: cliente.nome, solicitante: dono.email, prioridade: c.prioridade }),
    ...escritas,
  );
  for (const m of emails) await agendarEmail(m);
  await agendarIa(id);
  return json(visivel(eu, (await ctx.db.obter<Chamado>(chaveChamado(id)))!, config), 201);
}

async function conferirCopias(ctx: Contexto, cliente: string, emails: string[]) {
  const unicos = [...new Set(emails)];
  for (const e of unicos) {
    const p = (await ctx.contas.porEmail(e))?.valor;
    exigir(p?.ativo && p.perfil === "solicitante" && p.cliente === cliente, 400, "Só pessoas ativas do mesmo cliente podem ficar em cópia.");
  }
  return unicos;
}

async function mudarCampo(ctx: Contexto, eu: Pessoa, r: Registro<Chamado>, d: z.infer<typeof alteracaoCampo>) {
  exigir(r.tx === d.versao, 409, "O chamado foi atualizado por outra pessoa. Atualize a tela e tente de novo.");
  const c: Chamado = structuredClone(r.valor);
  exigir(!c.arquivado, 409, "Chamado arquivado não pode ser alterado.");
  const em = agora();
  const config = await lerConfigs(ctx);
  const escritas: Escrita[] = [];
  const emails: Mensagem[] = [];
  const nomeDe = async (email: string) => email ? (await ctx.contas.porEmail(email))?.valor.nome ?? email : "ninguém";
  const anterior = String(c[d.campo] ?? "");
  exigir(anterior !== d.valor, 400, "Nada mudou.");
  switch (d.campo) {
    case "estado": {
      exigir(transicoes[c.estado].includes(d.valor), 409, "Essa mudança de status não é permitida.");
      const de = c.estado;
      c.estado = d.valor;
      c.historico.push(evento(eu, "Status", de + " → " + d.valor, { em }));
      if (concluido(de) && !concluido(d.valor)) {
        c.reaberturas++;
        c.resolvidoEm = undefined;
        c.encerradoEm = undefined;
        c.alertas = [];
        escritas.push(notificar(c.solicitante, c, "Chamado reaberto pela equipe", em));
      }
      if (d.valor === "Resolvido") {
        c.resolvidoEm = em;
        marcarPrimeiro(c, eu, em);
        if (config.mensagens.resolucao.ativa) c.historico.push(automatica(preencher(config.mensagens.resolucao.texto, c), em));
        escritas.push(notificar(c.solicitante, c, "Chamado resolvido. Confirme a solução.", em));
      } else if (d.valor === "Encerrado") {
        c.encerradoEm = em;
        escritas.push(notificar(c.solicitante, c, "Chamado encerrado. Avalie o atendimento.", em));
        emails.push(pedidoAvaliacao(ctx, c, config.prazos.avaliarDias));
      } else {
        if (!["Aberto", "Em triagem"].includes(d.valor)) marcarPrimeiro(c, eu, em);
        escritas.push(notificar(c.solicitante, c, "Status: " + d.valor, em));
      }
      break;
    }
    case "prioridade":
      c.prioridade = d.valor;
      c.ajustada = true;
      c.alertas = [];
      c.historico.push(evento(eu, "Urgência", "Urgência ajustada pela equipe: " + anterior + " → " + d.valor, { em, interno: true }));
      break;
    case "tipo":
      c.tipo = d.valor;
      c.certeza = null;
      c.historico.push(evento(eu, "Campo", "Tipo: " + anterior + " → " + d.valor, { em, interno: true }));
      break;
    case "categoria": {
      const cat = config.categorias.find(x => x.id === d.valor);
      exigir(cat, 400, "Escolha uma categoria válida.");
      c.categoria = cat.id;
      c.subcategoria = cat.subcategorias[0]!;
      c.certeza = null;
      c.equipe = cat.equipe || c.equipe;
      c.historico.push(evento(eu, "Campo", "Categoria: " + (config.categorias.find(x => x.id === anterior)?.nome ?? anterior) + " → " + cat.nome, { em, interno: true }));
      break;
    }
    case "subcategoria":
      exigir(config.categorias.find(x => x.id === c.categoria)?.subcategorias.includes(d.valor), 400, "Escolha uma subcategoria válida.");
      c.subcategoria = d.valor;
      c.certeza = null;
      c.historico.push(evento(eu, "Campo", "Subcategoria: " + anterior + " → " + d.valor, { em, interno: true }));
      break;
    case "equipe":
      exigir(!d.valor || config.equipes.some(x => x.id === d.valor), 400, "Escolha uma equipe válida.");
      c.equipe = d.valor;
      c.historico.push(evento(eu, "Campo", "Equipe: " + (config.equipes.find(x => x.id === anterior)?.nome ?? (anterior || "nenhuma")) + " → " + (config.equipes.find(x => x.id === d.valor)?.nome ?? "nenhuma"), { em, interno: true }));
      break;
    case "responsavel": {
      const p = d.valor ? (await ctx.contas.porEmail(d.valor))?.valor : undefined;
      exigir(!d.valor || (p?.ativo && interno(p.perfil)), 400, "Escolha uma pessoa ativa da equipe.");
      c.responsavel = d.valor;
      c.historico.push(evento(eu, "Responsável", "Responsável: " + await nomeDe(anterior) + " → " + await nomeDe(d.valor), { em }));
      if (p) {
        if (p.email !== eu.email) {
          escritas.push(notificar(p.email, c, "Chamado atribuído a você", em));
          emails.push(emailChamado(ctx, p.email, c, "Chamado atribuído", ["O chamado foi atribuído a você por " + eu.nome + "."]));
        }
        escritas.push(notificar(c.solicitante, c, "Responsável definido: " + p.nome, em));
      }
      break;
    }
    case "duplicado": {
      if (d.valor) {
        exigir(d.valor !== c.id, 400, "Um chamado não pode duplicar ele mesmo.");
        const outro = await ctx.db.obter<Chamado>(chaveChamado(d.valor));
        exigir(outro, 400, "Chamado original não encontrado.");
        c.historico.push(evento(eu, "Campo", "Marcado como duplicado de " + outro.valor.numero, { em }));
      } else c.historico.push(evento(eu, "Campo", "Deixou de ser duplicado", { em }));
      c.duplicado = d.valor;
      break;
    }
    case "projeto": {
      const cli = (await ctx.db.obter<Cliente>(chaveCliente(c.cliente)))?.valor;
      exigir(!cli?.projetos?.length || cli.projetos.includes(d.valor), 400, "Escolha um dos projetos do cliente.");
      c.projeto = d.valor;
      c.historico.push(evento(eu, "Campo", "Projeto: " + (anterior || "nenhum") + " → " + (d.valor || "nenhum"), { em }));
      break;
    }
    case "servico":
      c.servico = d.valor;
      c.historico.push(evento(eu, "Campo", "Serviço: " + (anterior || "nenhum") + " → " + (d.valor || "nenhum"), { em }));
      break;
  }
  c.atualizadoEm = em;
  await ctx.db.gravar(...gravarChamado(r, c, eu.email, "alterar chamado"), ...escritas);
  for (const m of emails) await agendarEmail(m);
  return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, config));
}

async function responder(ctx: Contexto, eu: Pessoa, r: Registro<Chamado>, entrada: { dados: unknown; arquivos: File[] }) {
  const bruto = (entrada.dados ?? {}) as Record<string, unknown>;
  const d = validar(mensagem.partial({ texto: true }), bruto);
  exigir(d.texto || entrada.arquivos.length, 400, "Escreva uma mensagem ou anexe um arquivo.");
  await conferirArquivos(entrada.arquivos);
  const c: Chamado = structuredClone(r.valor);
  exigir(!c.arquivado, 409, "Chamado arquivado não recebe mensagens.");
  exigir(c.estado !== "Encerrado", 409, "Reabra o chamado antes de escrever.");
  const em = agora();
  const anexos = await guardarArquivos(ctx, c.id, eu, entrada.arquivos, em);
  c.anexos.push(...anexos);
  const equipe = interno(eu.perfil);
  c.historico.push(evento(eu, "Mensagem", d.texto ?? "", { em, anexos: anexos.map(a => a.id) }));
  const escritas: Escrita[] = [];
  const emails: Mensagem[] = [];
  const resumoTexto = (d.texto ?? "").slice(0, 1500) || "Enviou " + anexos.length + (anexos.length === 1 ? " anexo." : " anexos.");
  if (equipe) {
    marcarPrimeiro(c, eu, em);
    if (!c.responsavel) {
      c.responsavel = eu.email;
      c.historico.push(evento(eu, "Responsável", eu.nome + " assumiu o chamado", { em }));
    }
    if (c.estado === "Aberto" || c.estado === "Em triagem") {
      c.historico.push(evento(eu, "Status", c.estado + " → Em atendimento", { em }));
      c.estado = "Em atendimento";
    }
    for (const e of [c.solicitante, ...c.emCopia]) {
      escritas.push(notificar(e, c, eu.nome + " respondeu", em));
      emails.push(emailChamado(ctx, e, c, "Nova mensagem", [eu.nome + " escreveu:", "", resumoTexto]));
    }
  } else {
    if (c.estado === "Aguardando solicitante" || c.estado === "Resolvido") {
      const de = c.estado;
      c.estado = "Em atendimento";
      if (de === "Resolvido") { c.reaberturas++; c.resolvidoEm = undefined; c.alertas = []; }
      c.historico.push(evento(eu, "Status", de + " → Em atendimento", { em }));
    }
    const avisar = c.responsavel ? [c.responsavel] : (await gestoresAtivos(ctx)).map(g => g.email);
    for (const e of avisar) {
      escritas.push(notificar(e, c, eu.nome + " escreveu", em));
      if (c.responsavel) emails.push(emailChamado(ctx, e, c, "Nova mensagem do cliente", [eu.nome + " escreveu:", "", resumoTexto]));
    }
    for (const e of [c.solicitante, ...c.emCopia].filter(x => x !== eu.email)) escritas.push(notificar(e, c, eu.nome + " escreveu", em));
  }
  c.atualizadoEm = em;
  await ctx.db.gravar(...gravarChamado(r, c, eu.email, "responder chamado"), ...escritas);
  for (const m of emails) await agendarEmail(m);
  return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, await lerConfigs(ctx)), 201);
}

export const rotasChamados = [
  rota("GET", "/api/catalogo", {}, async ({ ctx, eu }) => {
    const [categorias, equipes, pessoas, clientes] = await Promise.all([
      lerConfig(ctx, "categorias"), lerConfig(ctx, "equipes"), ctx.contas.listar(), ctx.db.listar<Cliente>(prefixoCliente),
    ]);
    const equipeInterna = interno(eu.perfil);
    const ativos = clientes.map(r => r.valor).filter(c => !c.arquivado && (equipeInterna || c.id === eu.cliente));
    const visiveis = pessoas.filter(p => p.ativo && (equipeInterna || (p.perfil === "solicitante" && p.cliente === eu.cliente)));
    return json({
      categorias: categorias.valor, equipes: equipes.valor,
      clientes: ativos.map(c => ({ id: c.id, nome: c.nome, sigla: c.sigla, projetos: c.projetos ?? [] })).sort((a, b) => a.nome.localeCompare(b.nome)),
      pessoas: visiveis.map(p => ({ email: p.email, nome: p.nome, perfil: p.perfil, cliente: p.cliente ?? "", equipes: p.equipes ?? [] })).sort((a, b) => a.nome.localeCompare(b.nome)),
      ia: equipeInterna && iaLigada(),
    } satisfies Catalogo);
  }),

  rota("GET", "/api/chamados", {}, async ({ url, ctx, eu }) => {
    const lista = url.searchParams.get("lista") === "concluidos" ? "concluidos" : "abertos";
    const config = await lerConfigs(ctx);
    const todos = (await ctx.db.listar<Chamado>(prefixoChamado)).filter(r => podeVer(eu, r.valor)
      && (lista === "abertos" ? r.valor.estado !== "Encerrado" && !r.valor.arquivado : r.valor.estado === "Encerrado" || r.valor.arquivado));
    return json(todos.sort((a, b) => b.valor.abertoEm.localeCompare(a.valor.abertoEm))
      .map(r => ({ ...visivel(eu, r, config), historico: [], anexos: [], descricao: r.valor.descricao.slice(0, 200) })));
  }),

  rota("POST", "/api/chamados/sugestoes", {}, async ({ req, ctx, eu }) => {
    const d = await corpo(req, pesquisa);
    const cliente = interno(eu.perfil) ? d.cliente : eu.cliente ?? "";
    const atual = d.chamado ? await buscar(ctx, eu, d.chamado) : undefined;
    const assunto = atual?.valor.assunto ?? d.assunto, descricao = atual?.valor.descricao ?? d.descricao;
    const categorias = (await lerConfig(ctx, "categorias")).valor;
    const auto = classificar(assunto, descricao, categorias);
    const artigos = (await ctx.db.listar<Artigo>(prefixoArtigo)).map(r => r.valor)
      .filter(a => a.publicado && !a.arquivado && (!a.cliente || a.cliente === (atual?.valor.cliente ?? cliente)));
    const abertos = (await ctx.db.listar<Chamado>(prefixoChamado)).map(r => r.valor)
      .filter(c => podeVer(eu, c) && !c.arquivado && c.id !== atual?.valor.id && (!cliente && !atual || c.cliente === (atual?.valor.cliente ?? cliente)));
    return json({
      ...auto, urgencia: detectarUrgencia(assunto, descricao).nivel,
      artigos: sugerirArtigos(assunto, descricao, artigos).map(a => ({ id: a.id, titulo: a.titulo })),
      parecidos: parecidos(assunto, descricao, abertos).map(c => ({ id: c.id, numero: c.numero, assunto: c.assunto, estado: c.estado })),
    } satisfies Sugestao);
  }),

  rota("POST", "/api/chamados", { permissao: "chamados.abrir" }, async ({ req, ctx, eu }) => abrir(ctx, eu, await lerEntrada(req))),

  rota("GET", "/api/chamados/:id", {}, async ({ params, ctx, eu }) => json(visivel(eu, await buscar(ctx, eu, params.id), await lerConfigs(ctx)))),

  rota("PATCH", "/api/chamados/:id/campo", { permissao: "chamados.atender" }, async ({ req, params, ctx, eu }) =>
    mudarCampo(ctx, eu, await buscar(ctx, eu, params.id), await corpo(req, alteracaoCampo))),

  rota("PUT", "/api/chamados/:id/copia", {}, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, copia);
    const r = await buscar(ctx, eu, params.id);
    exigir(interno(eu.perfil) || r.valor.solicitante === eu.email, 403, "Só o solicitante ou a equipe mudam quem está em cópia.");
    exigir(r.tx === d.versao, 409, "O chamado foi atualizado por outra pessoa. Atualize a tela e tente de novo.");
    exigir(!r.valor.arquivado, 409, "Chamado arquivado não pode ser alterado.");
    const c: Chamado = structuredClone(r.valor);
    const novos = await conferirCopias(ctx, c.cliente, d.emCopia.filter(e => e !== c.solicitante));
    const entraram = novos.filter(e => !c.emCopia.includes(e));
    c.emCopia = novos;
    c.atualizadoEm = agora();
    c.historico.push(evento(eu, "Em cópia", novos.length ? "Em cópia: " + novos.join(", ") : "Ninguém em cópia", { em: c.atualizadoEm }));
    await ctx.db.gravar(...gravarChamado(r, c, eu.email, "alterar cópias"), ...entraram.map(e => notificar(e, c, "Você está em cópia deste chamado", c.atualizadoEm)));
    return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, await lerConfigs(ctx)));
  }),

  rota("POST", "/api/chamados/:id/mensagens", {}, async ({ req, params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    return responder(ctx, eu, r, await lerEntrada(req));
  }),

  rota("POST", "/api/chamados/:id/confirmar", {}, async ({ req, params, ctx, eu }) => {
    await corpo(req, versao);
    const r = await buscar(ctx, eu, params.id);
    exigir(r.valor.solicitante === eu.email, 403, "Só o solicitante confirma a solução.");
    exigir(r.valor.estado === "Resolvido", 409, "O chamado precisa estar resolvido.");
    const config = await lerConfigs(ctx);
    const c: Chamado = structuredClone(r.valor);
    c.estado = "Encerrado";
    c.encerradoEm = c.atualizadoEm = agora();
    c.historico.push(evento(eu, "Status", "Resolvido → Encerrado (solução confirmada)", { em: c.encerradoEm }));
    await ctx.db.gravar(...gravarChamado(r, c, eu.email, "confirmar solução"), ...(c.responsavel ? [notificar(c.responsavel, c, "Solução confirmada pelo cliente", c.encerradoEm)] : []));
    return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, config));
  }),

  rota("POST", "/api/chamados/:id/reabrir", {}, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, z.object({ motivo: z.string().trim().min(1).max(2000) }));
    const r = await buscar(ctx, eu, params.id);
    exigir(r.valor.solicitante === eu.email || interno(eu.perfil), 403, "Só o solicitante ou a equipe reabrem o chamado.");
    exigir(concluido(r.valor.estado), 409, "O chamado precisa estar resolvido ou encerrado.");
    exigir(!r.valor.arquivado, 409, "Chamado arquivado não pode ser reaberto. Abra um novo.");
    const c: Chamado = structuredClone(r.valor);
    const em = agora();
    c.historico.push(evento(eu, "Status", c.estado + " → Em atendimento (reaberto)", { em }), evento(eu, "Mensagem", d.motivo, { em }));
    c.estado = "Em atendimento";
    c.reaberturas++;
    c.resolvidoEm = c.encerradoEm = undefined;
    c.alertas = [];
    c.atualizadoEm = em;
    const avisar = c.responsavel ? [c.responsavel] : (await gestoresAtivos(ctx)).map(g => g.email);
    await ctx.db.gravar(...gravarChamado(r, c, eu.email, "reabrir chamado"), ...avisar.map(e => notificar(e, c, "Chamado reaberto", em)));
    return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, await lerConfigs(ctx)));
  }),

  rota("POST", "/api/chamados/:id/avaliar", {}, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, avaliacao);
    const r = await buscar(ctx, eu, params.id);
    exigir(r.valor.solicitante === eu.email, 403, "Só o solicitante avalia o atendimento.");
    exigir(!r.valor.avaliacao, 409, "Este atendimento já foi avaliado.");
    exigir(!r.valor.arquivado, 409, "O prazo para avaliar este chamado terminou.");
    const config = await lerConfigs(ctx);
    exigir(podeAvaliar(r.valor, config.prazos.avaliarDias), 409, "O prazo para avaliar este chamado terminou.");
    const c: Chamado = structuredClone(r.valor);
    c.avaliacao = { nota: d.nota, comentario: d.comentario, em: agora() };
    c.historico.push(evento(eu, "Avaliação", "★".repeat(d.nota) + "☆".repeat(5 - d.nota) + (d.comentario ? "\n" + d.comentario : ""), { em: c.avaliacao.em }));
    await ctx.db.gravar(...gravarChamado(r, c, eu.email, "avaliar atendimento"), ...(c.responsavel ? [notificar(c.responsavel, c, "Atendimento avaliado com " + d.nota + " de 5", c.avaliacao.em)] : []));
    return json(visivel(eu, (await ctx.db.obter<Chamado>(r.chave))!, config));
  }),

  rota("GET", "/api/chamados/:id/anexos/:anexo", {}, async ({ url, params, ctx, eu }) => {
    const r = await buscar(ctx, eu, params.id);
    const a = r.valor.anexos.find(x => x.id === params.anexo);
    exigir(a, 404, "Anexo não encontrado.");
    const arquivo = Bun.file(join(pastaAnexos(ctx, r.valor.id), a.id));
    exigir(await arquivo.exists(), 404, "Anexo não encontrado.");
    const ext = a.nome.split(".").at(-1)?.toLowerCase() ?? "";
    const verNaTela = url.searchParams.get("ver") === "1" && imagens.has(ext);
    const nome = encodeURIComponent(a.nome);
    return new Response(arquivo, { headers: {
      "content-type": verNaTela ? a.tipo : "application/octet-stream", "x-content-type-options": "nosniff", "cache-control": "private, no-store",
      "content-disposition": (verNaTela ? "inline" : "attachment") + "; filename*=UTF-8''" + nome,
      "content-security-policy": "default-src 'none'; sandbox",
    } });
  }),
];
