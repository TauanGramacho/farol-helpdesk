import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";
import type { Notificacao } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { tempoRelativo } from "@/components/chamados";
import { Cabecalho, Carregando, Erro, Vazio } from "@/components/comum";
import { useAcao, useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";

export const useNotificacoes = () => useConsulta<Notificacao[]>("notificacoes");

export function Notificacoes() {
  const lista = useNotificacoes();
  const ler = useAcao<unknown, { ids: string[] }>("notificacoes/lidas");
  const novas = lista.data?.filter(n => !n.lida).length ?? 0;
  return <>
    <Cabecalho icone={Bell} titulo="Notificações" descricao="Respostas, mudanças de status e avisos de prazo dos seus chamados."
      acoes={novas > 0 && <Button variant="outline" onClick={() => ler.mutate({ ids: [] })} disabled={ler.isPending}><CheckCheck />Marcar todas como lidas</Button>} />
    <Erro erro={lista.error ?? ler.error} />
    {lista.isPending ? <Carregando linhas={4} /> : <div className="entrar-sobe max-w-3xl overflow-hidden rounded-2xl border bg-card shadow-cartao">
    {lista.data && !lista.data.length && <Vazio icone={Bell} titulo="Nenhuma notificação" texto="Quando houver resposta ou mudança nos seus chamados, ela aparece aqui." />}
    <ul className="divide-y divide-border/70">
      {lista.data?.map(n => <li key={n.id}>
        <Link to="/chamados/$id" params={{ id: n.chamado }} onClick={() => { if (!n.lida) ler.mutate({ ids: [n.id] }); }}
          className={cn("flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-accent/40", !n.lida && "bg-accent/30")}>
          <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.lida ? "bg-transparent" : "bg-marca shadow-[0_0_8px_#61ce70]")} aria-label={n.lida ? undefined : "Não lida"} />
          <span className="grid min-w-0 gap-0.5">
            <span className="text-sm"><b className="font-mono text-xs">{n.numero}</b> · {n.texto}</span>
            <span className="text-xs text-muted-foreground">{tempoRelativo(n.em)}</span>
          </span>
        </Link>
      </li>)}
    </ul>
    </div>}
  </>;
}
