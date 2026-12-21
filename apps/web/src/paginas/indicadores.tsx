import { useState, type ReactNode } from "react";
import { ChartColumn, CheckCircle2, Download, Hourglass, Inbox, Reply, Star, Timer, Wrench, type LucideIcon } from "lucide-react";
import { duracao, type Indicadores as Dados } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useCatalogo } from "@/components/chamados";
import { Cabecalho, ComAvatar, Erro, Esqueleto } from "@/components/comum";
import { useConsulta } from "@/lib/api";
import { cn } from "@/lib/utils";

export function Indicadores() {
  const catalogo = useCatalogo();
  const [de, setDe] = useState(() => new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10));
  const [ate, setAte] = useState("");
  const [cliente, setCliente] = useState("");
  const filtro = new URLSearchParams({ de, ate, cliente }).toString();
  const dados = useConsulta<Dados>("indicadores?" + filtro);
  const d = dados.data;
  return <>
    <Cabecalho icone={ChartColumn} titulo="Indicadores" descricao="Chamados abertos no período escolhido."
      acoes={<Button variant="outline" render={<a href={"/api/indicadores/exportar?" + filtro} download="chamados.csv" />} nativeButton={false}><Download />Exportar planilha</Button>} />
    <div className="entrar-sobe mb-6 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 shadow-cartao">
      <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">De<Input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
      <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">Até<Input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
      <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">Cliente<NativeSelect value={cliente} onChange={e => setCliente(e.target.value)}>
        <option value="">Todos</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect></label>
    </div>
    <Erro erro={dados.error} />
    {!d ? !dados.error && <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Esqueleto key={i} className="h-36 rounded-2xl" />)}</div> : <div className="grid gap-6">
      <div className="entrar-sobe grid grid-cols-2 gap-4 md:grid-cols-4">
        <Numero rotulo="Chamados" icone={Inbox} valor={d.total} />
        <Numero rotulo="Em aberto" icone={Hourglass} estado={d.semResponsavel ? "atencao" : "neutro"} valor={d.abertos} dica={d.semResponsavel ? d.semResponsavel + " sem responsável" : undefined} />
        <Numero rotulo="Resolvidos" icone={CheckCircle2} valor={d.resolvidos} dica={d.reabertos ? d.reabertos + " reabertos" : undefined} />
        <Numero rotulo="Prazos cumpridos" icone={Timer} estado={d.slaCumprido !== null && d.slaCumprido < 80 ? "perigo" : "neutro"} valor={d.slaCumprido === null ? "—" : d.slaCumprido + "%"} />
        <Numero rotulo="Primeiro atendimento (média)" icone={Reply} valor={d.tempoPrimeiro === null ? "—" : duracao(d.tempoPrimeiro)} />
        <Numero rotulo="Resolução (média)" icone={Wrench} valor={d.tempoResolucao === null ? "—" : duracao(d.tempoResolucao)} />
        <Numero rotulo="Avaliação média" icone={Star} valor={d.avaliacao === null ? "—" : d.avaliacao.toString().replace(".", ",") + " de 5"} dica={d.avaliacoes + (d.avaliacoes === 1 ? " avaliação" : " avaliações")} />
      </div>
      <div className="entrar-sobe grid gap-4 lg:grid-cols-2">
        <Barras titulo="Por prioridade" linhas={d.porPrioridade} />
        <Barras titulo="Por status" linhas={d.porEstado} />
        <Barras titulo="Por categoria" linhas={d.porCategoria} />
        <Barras titulo="Por cliente" linhas={d.porCliente} />
        <Barras titulo="Por tipo" linhas={d.porTipo} />
        <Painel titulo="Por responsável">
          {!d.porResponsavel.length ? <p className="text-sm text-muted-foreground">Sem dados.</p> : <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2 font-semibold">Pessoa</th><th className="pb-2 text-right font-semibold">Em aberto</th><th className="pb-2 text-right font-semibold">Resolvidos</th></tr></thead>
            <tbody>{d.porResponsavel.map(p => <tr key={p.responsavel} className="border-t border-border/70"><td className="py-2"><ComAvatar nome={p.responsavel} /></td><td className="text-right font-semibold tabular-nums">{p.abertos}</td><td className="text-right font-semibold tabular-nums">{p.resolvidos}</td></tr>)}</tbody>
          </table>}
        </Painel>
      </div>
    </div>}
  </>;
}

const coresIcone = { neutro: "bg-accent text-marca-escura", atencao: "bg-amber-100 text-amber-700", perigo: "bg-red-100 text-red-700" };

function Numero({ rotulo, valor, dica, icone: Icone, estado = "neutro" }: { rotulo: string; valor: number | string; dica?: string; icone: LucideIcon; estado?: keyof typeof coresIcone }) {
  return <div className={cn("flex h-full flex-col gap-4 rounded-2xl border bg-card p-5 shadow-cartao",
    estado === "atencao" && "border-amber-200 bg-gradient-to-br from-amber-50/80 to-card", estado === "perigo" && "border-red-200 bg-gradient-to-br from-red-50/80 to-card")}>
    <span className={cn("grid size-10 place-items-center rounded-xl", coresIcone[estado])}><Icone className="size-5" /></span>
    <div className="grid gap-1">
      <span className="text-sm font-medium text-muted-foreground">{rotulo}</span>
      <span className="text-3xl font-extrabold tracking-tight tabular-nums">{valor}</span>
      {dica && <span className="text-xs text-muted-foreground">{dica}</span>}
    </div>
  </div>;
}

function Painel({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <section className="rounded-2xl border bg-card shadow-cartao">
    <h2 className="border-b px-5 py-3.5 text-sm font-bold">{titulo}</h2>
    <div className="p-5">{children}</div>
  </section>;
}

function Barras({ titulo, linhas }: { titulo: string; linhas: [string, number][] }) {
  const maximo = Math.max(1, ...linhas.map(([, n]) => n));
  return <Painel titulo={titulo}>
    {!linhas.some(([, n]) => n) ? <p className="text-sm text-muted-foreground">Sem dados.</p> : <ul className="grid gap-3">
      {linhas.map(([nome, n]) => <li key={nome} className="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-2 text-sm">
        <span className="truncate" title={nome}>{nome}</span>
        <span className="h-2.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full gradiente-marca" style={{ width: (n / maximo * 100) + "%" }} /></span>
        <span className="text-right font-semibold tabular-nums">{n}</span>
      </li>)}
    </ul>}
  </Painel>;
}
