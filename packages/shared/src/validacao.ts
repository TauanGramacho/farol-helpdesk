import { z } from "zod";
import { estados, niveis, tiposChamado } from "./chamados";
import { alcances, perfis } from "./perfis";

export const texto = (maximo: number) => z.string().trim().min(1).max(maximo);
export const opcional = (maximo: number) => z.string().trim().max(maximo);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const senhaNova = z.string().min(12, "Use pelo menos 12 caracteres.").max(128);
export const id = z.uuid();

export const login = z.object({ email, senha: z.string().min(1).max(128), lembrar: z.boolean().default(false) });
export const trocaSenha = z.object({ atual: z.string().min(1).max(128), nova: senhaNova });
export const pedidoSenha = z.object({ email });
export const redefinicao = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), nova: senhaNova });

export const desafio = z.object({ desafio: z.string().regex(/^[a-f0-9]{64}$/) });
export const codigoAcesso = desafio.extend({ codigo: z.string().trim().regex(/^\d{6}$/), confiar: z.boolean().default(false) });
export const seguranca = z.object({ duasEtapas: z.enum(alcances) });
export const ativar = z.object({ ativo: z.boolean() });

export const usuario = z.object({
  email,
  nome: texto(120),
  perfil: z.enum(perfis),
  ativo: z.boolean().default(true),
  senha: z.union([z.literal(""), senhaNova]).default(""),
  setor: opcional(80).default(""),
  cliente: z.union([z.literal(""), z.uuid()]).default(""),
  equipes: z.array(texto(40)).max(20).default([]),
  clientes: z.array(z.uuid()).max(200).default([]),
});

export const sigla = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, "Use de 2 a 6 letras ou números.");

export const cliente = z.object({
  nome: texto(160),
  sigla: z.union([z.literal(""), sigla]).default(""),
  projetos: z.array(texto(80)).max(50).default([]),
  documento: opcional(20).default(""),
  email: z.union([z.literal(""), email]).default(""),
  telefone: opcional(30).default(""),
  observacoes: opcional(2000).default(""),
  titulo: opcional(60).default(""),
  frase: opcional(140).default(""),
  cor: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).default(""),
});

export const versao = z.object({ versao: z.string().regex(/^\d+$/) });
const nivel = z.enum(niveis);
const identificador = z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Use letras minúsculas, números e hífen.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const configuracao = {
  equipes: z.array(z.object({ id: identificador, nome: texto(60) })).min(1).max(50),
  categorias: z.array(z.object({ id: identificador, nome: texto(60), subcategorias: z.array(texto(60)).min(1).max(30), equipe: z.string().max(40).default("") })).min(1).max(60),
  sla: z.array(z.object({
    id: identificador, cliente: z.union([z.literal(""), z.uuid()]).default(""), projeto: opcional(80).default(""), prioridade: nivel,
    primeiro: z.number().int().min(1).max(100_000), resolucao: z.number().int().min(1).max(500_000).nullable().default(null), util: z.boolean().default(true),
  })).max(200),
  horario: z.object({ inicio: hora, fim: hora, dias: z.array(z.number().int().min(0).max(6)).max(7), feriados: z.array(dia).max(200).default([]) })
    .refine(h => h.inicio < h.fim, { message: "O fim do expediente deve ser depois do início.", path: ["fim"] }),
  distribuicao: z.object({ automatica: z.boolean(), regras: z.array(z.object({ cliente: z.union([z.literal(""), z.uuid()]), urgencia: z.union([z.literal(""), nivel]), responsavel: email })).max(100) }),
  mensagens: z.object({
    abertura: z.object({ ativa: z.boolean(), minutos: z.number().int().min(1).max(1440), texto: texto(1000) }),
    resolucao: z.object({ ativa: z.boolean(), texto: texto(1000) }),
    lembrete: z.object({ ativa: z.boolean(), texto: texto(1000) }),
    encerramento: z.object({ ativa: z.boolean(), texto: texto(1000) }),
  }),
  prazos: z.object({ encerrarDias: z.number().int().min(1).max(90), lembreteDias: z.number().int().min(0).max(30), avaliarDias: z.number().int().min(1).max(60), arquivarDias: z.number().int().min(1).max(3650) }),
};

export const novoChamado = z.object({
  urgenciaDeclarada: z.union([z.literal(""), nivel]).default(""),
  assunto: texto(160),
  descricao: texto(8000),
  projeto: opcional(80).default(""),
  servico: opcional(120).default(""),
  tipo: z.union([z.literal(""), z.enum(tiposChamado)]).default(""),
  categoria: z.string().max(40).default(""),
  subcategoria: z.string().max(60).default(""),
  solicitante: z.union([z.literal(""), email]).default(""),
  emCopia: z.array(email).max(20).default([]),
});

export const pesquisa = z.object({ assunto: opcional(160).default(""), descricao: opcional(8000).default(""), cliente: z.union([z.literal(""), z.uuid()]).default(""), chamado: z.union([z.literal(""), z.uuid()]).default("") });

export const campos = ["estado", "prioridade", "tipo", "categoria", "subcategoria", "equipe", "responsavel", "duplicado", "projeto", "servico"] as const;
export const alteracaoCampo = z.discriminatedUnion("campo", [
  z.object({ campo: z.literal("estado"), valor: z.enum(estados) }),
  z.object({ campo: z.literal("prioridade"), valor: nivel }),
  z.object({ campo: z.literal("tipo"), valor: z.enum(tiposChamado) }),
  z.object({ campo: z.literal("categoria"), valor: z.string().max(40) }),
  z.object({ campo: z.literal("subcategoria"), valor: z.string().max(60) }),
  z.object({ campo: z.literal("equipe"), valor: z.string().max(40) }),
  z.object({ campo: z.literal("responsavel"), valor: z.union([z.literal(""), email]) }),
  z.object({ campo: z.literal("duplicado"), valor: z.union([z.literal(""), z.uuid()]) }),
  z.object({ campo: z.literal("projeto"), valor: opcional(80) }),
  z.object({ campo: z.literal("servico"), valor: opcional(120) }),
]).and(versao);

export const mensagem = z.object({ texto: texto(8000), anexos: z.array(z.uuid()).max(10).default([]) });
export const copia = z.object({ emCopia: z.array(email).max(20) }).and(versao);
export const avaliacao = z.object({ nota: z.number().int().min(1).max(5), comentario: opcional(1000).default("") });

export const artigo = z.object({
  titulo: texto(160), texto: texto(20_000), palavras: opcional(300).default(""), categoria: z.string().max(40).default(""),
  cliente: z.union([z.literal(""), z.uuid()]).default(""), publicado: z.boolean().default(true),
});
export const resposta = z.object({ titulo: texto(80), texto: texto(4000), atalho: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "Use de 2 a 30 letras, números ou hífen."), ativa: z.boolean().default(true) });

export const periodo = z.object({
  de: z.union([z.literal(""), dia]).default(""),
  ate: z.union([z.literal(""), dia]).default(""),
  cliente: z.union([z.literal(""), z.uuid()]).default(""),
});

export type EntradaUsuario = z.input<typeof usuario>;
export type EntradaCliente = z.input<typeof cliente>;
