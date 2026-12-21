import { interno, usuario, type Cliente } from "@codenity/shared";
import type { Contexto } from "../contexto";
import { chaveCliente, lerConfig } from "../helpdesk";
import { corpo, exigir, json, rota } from "../http";
import { agendarLinkSenha } from "../tarefas/email";

export const rotasUsuarios = [
  rota("GET", "/api/usuarios", { permissao: "usuarios.ver" }, async ({ ctx }) =>
    json((await ctx.contas.listar()).sort((a, b) => a.nome.localeCompare(b.nome)))),

  rota("POST", "/api/usuarios", { permissao: "usuarios.editar" }, async ({ req, ctx, eu }) => {
    const d = await corpo(req, usuario);
    await conferirVinculos(ctx, d);
    exigir(!await ctx.contas.porEmail(d.email), 409, "Já existe uma conta com esse e-mail.");
    const convite = !d.senha;
    exigir(!convite || (ctx.email && ctx.origem), 400, "O e-mail não está configurado. Informe uma senha inicial.");
    const { valor, escritas } = await ctx.contas.salvar(eu.email, d);
    await ctx.db.gravar(...escritas);
    if (convite) await agendarLinkSenha(valor.email, true);
    const { senha: _, ...publico } = valor;
    return json({ ...publico, convite }, 201);
  }),

  rota("PUT", "/api/usuarios/:email", { permissao: "usuarios.editar" }, async ({ req, params, ctx, eu }) => {
    const d = await corpo(req, usuario);
    exigir(d.email === params.email?.toLowerCase(), 400, "O e-mail não pode ser trocado. Crie outra conta.");
    const atual = await ctx.contas.porEmail(d.email);
    exigir(atual, 404, "Conta não encontrada.");
    await conferirVinculos(ctx, d);
    exigir(d.email !== eu.email || (d.ativo && d.perfil === "administrador"), 409, "Você não pode tirar seu próprio acesso de administrador.");
    const { valor, escritas } = await ctx.contas.salvar(eu.email, d, atual);
    const derrubar = d.senha || !d.ativo || atual.valor.perfil !== d.perfil ? ctx.sessoes.de(d.email) : [];
    await ctx.db.gravar(...escritas, ...ctx.sessoes.remover(derrubar));
    ctx.sessoes.esquecer(derrubar);
    const { senha: _, ...publico } = valor;
    return json(publico);
  }),

  rota("POST", "/api/usuarios/:email/convite", { permissao: "usuarios.editar" }, async ({ params, ctx }) => {
    const r = await ctx.contas.porEmail(params.email?.toLowerCase() ?? "");
    exigir(r?.valor.ativo, 404, "Conta ativa não encontrada.");
    exigir(await agendarLinkSenha(r.valor.email, true), 409, "O envio de e-mail não está configurado.");
    return json({ ok: true });
  }),
];

async function conferirVinculos(ctx: Contexto, d: { perfil: string; cliente: string; equipes: string[]; clientes: string[] }) {
  if (d.perfil === "solicitante") {
    const c = d.cliente ? await ctx.db.obter<Cliente>(chaveCliente(d.cliente)) : undefined;
    exigir(c && !c.valor.arquivado, 400, "Escolha o cliente do solicitante.");
    return;
  }
  exigir(interno(d.perfil as "atendente"), 400, "Perfil inválido.");
  const equipes = (await lerConfig(ctx, "equipes")).valor;
  exigir(d.equipes.every(e => equipes.some(x => x.id === e)), 400, "Escolha equipes que existem.");
  for (const id of d.clientes) {
    const c = await ctx.db.obter<Cliente>(chaveCliente(id));
    exigir(c, 400, "Escolha clientes que existem.");
  }
}
