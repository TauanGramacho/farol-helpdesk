import { auditar, type Registro } from "@codenity/db";
import {
  artigo, calcularSla, concluido, configuracao, interno, niveis, periodo, pode, resposta, versao,
  type Artigo, type Chamado, type Cliente, type Configuracoes, type Indicadores, type NomeConfiguracao, type Notificacao, type Pessoa, type Resposta,
} from "@codenity/shared";
import { z } from "zod";
import type { Contexto } from "../contexto";
import { agora, chaveConfig, lerConfig, lerConfigs, nomesConfiguracoes, prefixoArtigo, prefixoChamado, prefixoCliente, prefixoNotificacao, prefixoResposta } from "../helpdesk";
import { corpo, exigir, exigirPermissao, json, rota } from "../http";

const doConteudo = new Set<NomeConfiguracao>(["mensagens", "prazos"]);

async function conferirConfig(ctx: Contexto, nome: NomeConfiguracao, valor: unknown) {
  if (nome === "categorias") {
    const equipes = (await lerConfig(ctx, "equipes")).valor;
    const v = valor as Configuracoes["categorias"];
    exigir(new Set(v.map(c => c.id)).size === v.length, 400, "Há categorias com o mesmo identificador.");
    exigir(v.every(c => !c.equipe || equipes.some(e => e.id === c.equipe)), 400, "Uma categoria aponta para uma equipe que não existe.");
  }
  if (nome === "equipes") {
    const v = valor as Configuracoes["equipes"];
    exigir(new Set(v.map(e => e.id)).size === v.length, 400, "Há equipes com o mesmo identificador.");
  }
  if (nome === "sla") {
    const v = valor as Configuracoes["sla"];
    exigir(new Set(v.map(p => p.id)).size === v.length, 400, "Há regras de prazo com o mesmo identificador.");
    exigir(new Set(v.map(p => p.cliente + "|" + p.projeto + "|" + p.prioridade)).size === v.length, 400, "Há duas regras de prazo para o mesmo cliente, projeto e prioridade.");
  }
  if (nome === "distribuicao") {
    const pessoas = await ctx.contas.listar();
    const v = valor as Configuracoes["distribuicao"];
    exigir(v.regras.every(r => pessoas.some(p => p.email === r.responsavel && p.ativo && interno(p.perfil))), 400, "Cada regra precisa de um responsável ativo da equipe.");
  }
}

const notificacoesDe = async (ctx: Contexto, eu: Pessoa) => (await ctx.db.recentes<Notificacao>(prefixoNotificacao(eu.email), 100));

async function salvarItem<T extends { id: string }>(ctx: Contexto, eu: Pessoa, prefixo: string, nome: string, id: string | undefined, dados: Omit<T, "id" | "alteradoEm" | "alteradoPor"> & { versao?: string }) {
  const { versao: v, ...campos } = dados;
  const atual = id ? await ctx.db.obter<T>(prefixo + id) : undefined;
  exigir(!id || (atual && z.uuid().safeParse(id).success), 404, "Registro não encontrado.");
  exigir(!atual || atual.tx === v, 409, "Outra pessoa alterou este registro. Atualize a tela e tente de novo.");
  const valor = { ...atual?.valor, ...campos, id: id ?? crypto.randomUUID(), alteradoEm: agora(), alteradoPor: eu.email } as unknown as T;
  await ctx.db.gravar({ chave: prefixo + valor.id, valor, tx: atual?.tx ?? null }, auditar(eu.email, (atual ? "alterar " : "criar ") + nome, valor.id, atual?.valor, valor));
  return json({ ...(await ctx.db.obter<T>(prefixo + valor.id))!.valor, versao: (await ctx.db.obter<T>(prefixo + valor.id))!.tx }, atual ? 200 : 201);
}

const comVersao = <T>(r: Registro<T>) => ({ ...r.valor, versao: r.tx });

function noPeriodo(c: Chamado, p: z.infer<typeof periodo>) {
  const dia = c.abertoEm.slice(0, 10);
  return (!p.de || dia >= p.de) && (!p.ate || dia <= p.ate) && (!p.cliente || c.cliente === p.cliente);
}

const contar = (lista: string[]) => [...lista.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
const media = (n: number[]) => n.length ? Math.round(n.reduce((s, x) => s + x, 0) / n.length) : null;

async function calcularIndicadores(ctx: Contexto, p: z.infer<typeof periodo>) {
  const config = await lerConfigs(ctx);
  const lista = (await ctx.db.listar<Chamado>(prefixoChamado)).map(r => r.valor).filter(c => noPeriodo(c, p));
  const pessoas = await ctx.contas.listar();
  const clientes = (await ctx.db.listar<Cliente>(prefixoCliente)).map(r => r.valor);
  const nome = (email: string) => pessoas.find(x => x.email === email)?.nome ?? email;
  const slas = lista.map(c => ({ c, s: calcularSla(c, config.sla, config.horario) }));
  const prazos = slas.flatMap(({ s }) => [s.primeiro, s.resolucao]).filter(x => x && (x.situacao === "cumprido" || x.situacao === "estourado"));
  const responsaveis = [...new Set(lista.map(c => c.responsavel).filter(Boolean))];
  const avaliacoes = lista.map(c => c.avaliacao?.nota).filter((n): n is number => typeof n === "number");
  const r: Indicadores = {
    total: lista.length,
    abertos: lista.filter(c => !concluido(c.estado)).length,
    resolvidos: lista.filter(c => concluido(c.estado)).length,
    reabertos: lista.filter(c => c.reaberturas > 0).length,
    semResponsavel: lista.filter(c => !c.responsavel && !concluido(c.estado)).length,
    porEstado: contar(lista.map(c => c.estado)),
    porPrioridade: niveis.map(n => [n, lista.filter(c => c.prioridade === n).length] as [string, number]).reverse(),
    porCategoria: contar(lista.map(c => config.categorias.find(x => x.id === c.categoria)?.nome ?? (c.categoria || "Sem categoria"))),
    porCliente: contar(lista.map(c => clientes.find(x => x.id === c.cliente)?.nome ?? c.cliente)),
    porTipo: contar(lista.map(c => c.tipo)),
    porResponsavel: responsaveis.map(e => ({ responsavel: nome(e), abertos: lista.filter(c => c.responsavel === e && !concluido(c.estado)).length, resolvidos: lista.filter(c => c.responsavel === e && concluido(c.estado)).length }))
      .sort((a, b) => b.abertos + b.resolvidos - a.abertos - a.resolvidos),
    tempoPrimeiro: media(slas.filter(x => x.c.primeiroEm && x.s.primeiro).map(x => x.s.primeiro!.usado)),
    tempoResolucao: media(slas.filter(x => x.c.resolvidoEm && concluido(x.c.estado)).map(x => Math.round((Date.parse(x.c.resolvidoEm!) - Date.parse(x.c.abertoEm)) / 60_000))),
    slaCumprido: prazos.length ? Math.round(prazos.filter(x => x!.situacao === "cumprido").length / prazos.length * 100) : null,
    avaliacao: avaliacoes.length ? Math.round(avaliacoes.reduce((s, n) => s + n, 0) / avaliacoes.length * 10) / 10 : null,
    avaliacoes: avaliacoes.length,
  };
  return { r, lista, config, clientes, nome };
}

const celula = (v: unknown) => {
  const t = String(v ?? "");
  const seguro = /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
  return /[";\n\r]/.test(seguro) ? '"' + seguro.replaceAll('"', '""') + '"' : seguro;
};
const dataHora = (iso?: string) => iso ? new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 16).replace("T", " ") : "";

export const rotasGestao = [
  rota("GET", "/api/configuracoes", { permissao: "gestao.ver" }, async ({ ctx }) => {
    const lidas = await Promise.all(nomesConfiguracoes.map(async n => [n, await lerConfig(ctx, n)] as const));
    return json(Object.fromEntries(lidas));
  }),

  rota("PUT", "/api/configuracoes/:nome", { permissao: "gestao.ver" }, async ({ req, params, ctx, eu }) => {
    const nome = params.nome as NomeConfiguracao;
    exigir(nomesConfiguracoes.includes(nome), 404, "Configuração não encontrada.");
    exigirPermissao(eu, doConteudo.has(nome) ? "conteudo.editar" : "cadastros.editar");
    const d = await corpo(req, z.object({ valor: configuracao[nome], versao: z.string().regex(/^\d*$/) }));
    await conferirConfig(ctx, nome, d.valor);
    const atual = await ctx.db.obter(chaveConfig(nome));
    exigir((atual?.tx ?? "") === d.versao, 409, "Outra pessoa alterou esta configuração. Atualize a tela e tente de novo.");
    await ctx.db.gravar({ chave: chaveConfig(nome), valor: d.valor, tx: atual?.tx ?? null },
      auditar(eu.email, "alterar configuração", nome, { valor: atual?.valor ?? (await lerConfig(ctx, nome)).valor }, { valor: d.valor }));
    return json(await lerConfig(ctx, nome));
  }),

  rota("GET", "/api/artigos", { permissao: "artigos.ver" }, async ({ ctx, eu }) => {
    const editor = pode(eu.perfil, "conteudo.editar");
    const lista = (await ctx.db.listar<Artigo>(prefixoArtigo)).filter(r => editor ? true : r.valor.publicado && !r.valor.arquivado
      && (interno(eu.perfil) || !r.valor.cliente || r.valor.cliente === eu.cliente));
    return json(lista.map(comVersao).sort((a, b) => a.titulo.localeCompare(b.titulo)));
  }),

  rota("POST", "/api/artigos", { permissao: "conteudo.editar" }, async ({ req, ctx, eu }) =>
    salvarItem<Artigo>(ctx, eu, prefixoArtigo, "artigo", undefined, { ...await corpo(req, artigo), arquivado: false })),

  rota("PUT", "/api/artigos/:id", { permissao: "conteudo.editar" }, async ({ req, params, ctx, eu }) =>
    salvarItem<Artigo>(ctx, eu, prefixoArtigo, "artigo", params.id, await corpo(req, artigo.extend({ arquivado: z.boolean().default(false) }).and(versao)))),

  rota("GET", "/api/respostas", { permissao: "chamados.atender" }, async ({ ctx, eu }) => {
    const editor = pode(eu.perfil, "conteudo.editar");
    return json((await ctx.db.listar<Resposta>(prefixoResposta)).filter(r => editor || r.valor.ativa).map(comVersao).sort((a, b) => a.titulo.localeCompare(b.titulo)));
  }),

  rota("POST", "/api/respostas", { permissao: "conteudo.editar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, resposta);
    exigir(!(await ctx.db.listar<Resposta>(prefixoResposta)).some(r => r.valor.atalho === d.atalho), 409, "Já existe uma resposta com esse atalho.");
    return salvarItem<Resposta>(ctx, eu, prefixoResposta, "resposta rápida", undefined, d);
  }),

  rota("PUT", "/api/respostas/:id", { permissao: "conteudo.editar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, resposta.and(versao));
    exigir(!(await ctx.db.listar<Resposta>(prefixoResposta)).some(r => r.valor.atalho === d.atalho && r.valor.id !== params.id), 409, "Já existe uma resposta com esse atalho.");
    return salvarItem<Resposta>(ctx, eu, prefixoResposta, "resposta rápida", params.id, d);
  }),

  rota("GET", "/api/notificacoes", {}, async ({ ctx, eu }) => json((await notificacoesDe(ctx, eu)).map(r => r.valor))),

  rota("POST", "/api/notificacoes/lidas", {}, async ({ req, ctx, eu }) => {
    const d = await corpo(req, z.object({ ids: z.array(z.uuid()).max(100).default([]) }));
    const alvo = (await notificacoesDe(ctx, eu)).filter(r => !r.valor.lida && (!d.ids.length || d.ids.includes(r.valor.id)));
    if (alvo.length) await ctx.db.gravar(...alvo.map(r => ({ chave: r.chave, valor: { ...r.valor, lida: true }, tx: r.tx })));
    return json({ lidas: alvo.length });
  }),

  rota("GET", "/api/indicadores", { permissao: "indicadores.ver" }, async ({ url, ctx }) => {
    const p = periodo.safeParse(Object.fromEntries(url.searchParams));
    exigir(p.success, 400, "Revise o período.");
    return json((await calcularIndicadores(ctx, p.data)).r);
  }),

  rota("GET", "/api/indicadores/exportar", { permissao: "indicadores.ver" }, async ({ url, ctx }) => {
    const p = periodo.safeParse(Object.fromEntries(url.searchParams));
    exigir(p.success, 400, "Revise o período.");
    const { lista, config, clientes, nome } = await calcularIndicadores(ctx, p.data);
    const cabecalho = ["Número", "Cliente", "Projeto", "Assunto", "Solicitante", "Tipo", "Categoria", "Subcategoria", "Prioridade", "Status", "Responsável",
      "Aberto em", "Primeiro atendimento", "Resolvido em", "Encerrado em", "Prazo do primeiro atendimento", "Prazo de resolução", "Reaberturas", "Avaliação"];
    const linhas = lista.sort((a, b) => a.abertoEm.localeCompare(b.abertoEm)).map(c => {
      const s = calcularSla(c, config.sla, config.horario);
      return [c.numero, clientes.find(x => x.id === c.cliente)?.nome ?? c.cliente, c.projeto, c.assunto, c.nomeSolicitante, c.tipo,
        config.categorias.find(x => x.id === c.categoria)?.nome ?? c.categoria, c.subcategoria, c.prioridade, c.estado, c.responsavel ? nome(c.responsavel) : "",
        dataHora(c.abertoEm), dataHora(c.primeiroEm), dataHora(c.resolvidoEm), dataHora(c.encerradoEm), s.primeiro?.situacao ?? "", s.resolucao?.situacao ?? "", c.reaberturas, c.avaliacao?.nota ?? ""];
    });
    const csv = "﻿" + [cabecalho, ...linhas].map(l => l.map(celula).join(";")).join("\r\n");
    return new Response(csv, { headers: {
      "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=chamados.csv", "cache-control": "no-store", "x-content-type-options": "nosniff",
    } });
  }),
];
