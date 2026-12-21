import { niveis, tiposChamado, type Categoria, type Nivel, type TipoChamado } from "@codenity/shared";
import { z } from "zod";

export type RespostaIa = { urgencia: Nivel; tipo: TipoChamado; categoria: string; subcategoria: string; confianca: number };

const formato = z.object({
  urgencia: z.enum(niveis),
  tipo: z.enum(tiposChamado).catch("Incidente"),
  categoria: z.string().catch(""),
  subcategoria: z.string().catch(""),
  confianca: z.coerce.number().min(0).max(1).catch(0.6),
});

export const iaLigada = () => Boolean(process.env.GROQ_API_KEY?.trim());

export async function classificarComIa(assunto: string, descricao: string, categorias: Categoria[]): Promise<RespostaIa | undefined> {
  const chave = process.env.GROQ_API_KEY?.trim();
  if (!chave) return undefined;
  const lista = categorias.map(c => "- " + c.id + " (" + c.nome + "): " + c.subcategorias.join(", ")).join("\n");
  const instrucoes = [
    "Você classifica chamados de suporte de uma empresa de software. Responda só com um objeto JSON.",
    "Campos: urgencia (Baixa, Média, Alta ou Crítica), tipo (Incidente, Requisição, Dúvida ou Bug), categoria (o id), subcategoria (exatamente um nome da lista da categoria) e confianca (de 0 a 1).",
    "Crítica: serviço fora do ar, muita gente parada, perda de dados, risco de segurança ou impacto financeiro direto.",
    "Alta: erro que impede o trabalho de uma pessoa ou de um setor, sem alternativa.",
    "Média: problema com alternativa, lentidão ou erro parcial.",
    "Baixa: dúvida, ajuste visual, sugestão ou pedido sem pressa.",
    "Categorias:", lista,
  ].join("\n");
  const r = await fetch((process.env.GROQ_URL || "https://api.groq.com/openai/v1") + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + chave },
    body: JSON.stringify({
      model: process.env.GROQ_MODELO || "openai/gpt-oss-20b",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: instrucoes }, { role: "user", content: "Assunto: " + assunto.slice(0, 300) + "\nDescrição: " + descricao.slice(0, 4000) }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new RecusaIa("A classificação automática recusou o pedido (HTTP " + r.status + ").");
  if (!r.ok) throw new Error("Classificação automática indisponível (HTTP " + r.status + ").");
  const corpo = await r.json() as { choices?: { message?: { content?: string } }[] };
  const bruto = corpo.choices?.[0]?.message?.content ?? "";
  let dados: unknown;
  try { dados = JSON.parse(bruto); } catch { throw new RecusaIa("Resposta da classificação automática sem JSON."); }
  const d = formato.safeParse(dados);
  if (!d.success) throw new RecusaIa("Resposta da classificação automática fora do formato.");
  const categoria = categorias.find(c => c.id === d.data.categoria);
  return {
    ...d.data,
    categoria: categoria?.id ?? "",
    subcategoria: categoria?.subcategorias.includes(d.data.subcategoria) ? d.data.subcategoria : categoria?.subcategorias[0] ?? "",
  };
}

export class RecusaIa extends Error {}
