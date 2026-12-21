import { prefixoAuditoria, type RegistroAuditoria } from "@codenity/db";
import { normalizar } from "@codenity/shared";
import { json, rota } from "../http";

export const rotasAuditoria = [
  rota("GET", "/api/auditoria", { permissao: "auditoria.ver" }, async ({ url, ctx }) => {
    const busca = normalizar(url.searchParams.get("busca")?.trim().slice(0, 100) ?? "");
    const lista = (await ctx.db.recentes<RegistroAuditoria>(prefixoAuditoria, busca ? 1000 : 500)).map(r => r.valor);
    return json(busca ? lista.filter(a => normalizar(JSON.stringify(a)).includes(busca)).slice(0, 500) : lista);
  }),
];
