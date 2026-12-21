import { createHash } from "node:crypto";
import { join } from "node:path";
import { auditar, type Escrita, type Registro } from "@codenity/db";
import { configuracao, configuracoesPadrao, interno, type Chamado, type Cliente, type Configuracoes, type NomeConfiguracao, type Notificacao, type Pessoa } from "@codenity/shared";
import type { Mensagem } from "@codenity/email";
import type { Contexto } from "./contexto";

export const prefixoChamado = "helpdesk/chamado/";
export const chaveChamado = (id: string) => prefixoChamado + id;
export const chaveSequencia = (cliente: string) => "helpdesk/sequencia/" + cliente;
export const prefixoCliente = "app/cliente/";
export const chaveCliente = (id: string) => prefixoCliente + id;
export const prefixoArtigo = "helpdesk/artigo/";
export const prefixoResposta = "helpdesk/resposta/";
export const chaveConfig = (nome: NomeConfiguracao) => "helpdesk/config/" + nome;
const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
export const prefixoNotificacao = (email: string) => "helpdesk/notificacao/" + hash(email) + "/";
export const pastaAnexos = (ctx: Contexto, chamado: string) => join(ctx.arquivos, "anexos", chamado);

export const nomesConfiguracoes = Object.keys(configuracao) as NomeConfiguracao[];

export async function lerConfig<N extends NomeConfiguracao>(ctx: Contexto, nome: N): Promise<{ valor: Configuracoes[N]; versao: string }> {
  const r = await ctx.db.obter<Configuracoes[N]>(chaveConfig(nome));
  return r ? { valor: r.valor, versao: r.tx } : { valor: configuracoesPadrao[nome], versao: "" };
}

export async function lerConfigs(ctx: Contexto) {
  const lidas = await Promise.all(nomesConfiguracoes.map(async n => [n, (await lerConfig(ctx, n)).valor] as const));
  return Object.fromEntries(lidas) as Configuracoes;
}

export const agora = () => new Date().toISOString();

export function notificar(email: string, c: Pick<Chamado, "id" | "numero">, texto: string, em = agora()): Escrita {
  const id = crypto.randomUUID();
  const valor: Notificacao = { id, em, chamado: c.id, numero: c.numero, texto, lida: false };
  return { chave: prefixoNotificacao(email) + em + "/" + id, valor, tx: null };
}

export const evento = (eu: Pick<Pessoa, "nome" | "email" | "perfil">, acao: string, texto: string, extra: { interno?: boolean; anexos?: string[]; em?: string } = {}) => ({
  id: crypto.randomUUID(), em: extra.em ?? agora(), por: eu.nome, autor: eu.email, acao, texto,
  ...(extra.anexos?.length && { anexos: extra.anexos }), ...(extra.interno && { interno: true }), ...(!interno(eu.perfil) && { cliente: true }),
});

export const sistema = { nome: "Sistema", email: "", perfil: "administrador" as const };

export const automatica = (texto: string, em = agora()) => ({ id: crypto.randomUUID(), em, por: "Sistema", autor: "", acao: "Mensagem automática", texto });

export const gravarChamado = (r: Registro<Chamado>, valor: Chamado, por: string, acao: string) => [
  { chave: r.chave, valor, tx: r.tx },
  auditar(por, acao, valor.numero, resumo(r.valor), resumo(valor)),
] satisfies Escrita[];

const resumo = (c: Chamado) => ({
  estado: c.estado, prioridade: c.prioridade, tipo: c.tipo, categoria: c.categoria, subcategoria: c.subcategoria, equipe: c.equipe,
  responsavel: c.responsavel, duplicado: c.duplicado, projeto: c.projeto, servico: c.servico, emCopia: c.emCopia.join(", "), arquivado: c.arquivado,
  avaliacao: c.avaliacao?.nota ?? "",
});

export const linkChamado = (ctx: Contexto, c: Pick<Chamado, "id">) => ctx.origem ? ctx.origem + "/chamados/" + c.id : "";

export function emailChamado(ctx: Contexto, para: string, c: Chamado, titulo: string, linhas: string[]): Mensagem {
  const link = linkChamado(ctx, c);
  return {
    para, assunto: ctx.sistema + " · " + c.numero + " · " + titulo,
    texto: [...linhas, "", "Chamado " + c.numero + ": " + c.assunto, ...(link ? ["", link] : [])].join("\n"),
  };
}

export const nomeDoCliente = async (ctx: Contexto, id: string) => (await ctx.db.obter<Cliente>(chaveCliente(id)))?.valor.nome ?? "";
