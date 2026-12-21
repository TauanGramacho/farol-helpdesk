import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Inbox, Plus, Search, SearchX, X } from "lucide-react";
import { estados, niveis, normalizar, type ChamadoVisivel, type Estado } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Alternador, Cabecalho, Carregando, Erro, Vazio } from "@/components/comum";
import { Estado as Situacao, MarcaPrazo, nomesDo, Prioridade, situacaoSla, tempoRelativo, useCatalogo } from "@/components/chamados";
import { useConsulta } from "@/lib/api";
import { usePessoa, usePode } from "@/lib/sessao";

type Lista = "abertos" | "concluidos";
type Modo = "lista" | "quadro";

export function Chamados() {
  const eu = usePessoa();
  const equipe = usePode("chamados.atender");
  const [lista, setLista] = useState<Lista>("abertos");
  const [modo, setModo] = useState<Modo>("lista");
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [cliente, setCliente] = useState("");
  const [meus, setMeus] = useState("");
  const dados = useConsulta<ChamadoVisivel[]>("chamados?lista=" + lista);
  const catalogo = useCatalogo();
  const nomes = nomesDo(catalogo.data);

  const visiveis = useMemo(() => (dados.data ?? []).filter(c => {
    const termo = normalizar(busca.trim());
    return (!termo || normalizar(c.numero + " " + c.assunto + " " + c.nomeSolicitante + " " + c.descricao).includes(termo))
      && (!estado || c.estado === estado) && (!prioridade || c.prioridade === prioridade) && (!cliente || c.cliente === cliente)
      && (!meus || (meus === "meus" ? c.responsavel === eu.email : meus === "sem" ? !c.responsavel : situacaoSla(c.sla) === "estourado"));
  }), [dados.data, busca, estado, prioridade, cliente, meus, eu.email]);

  const filtrando = Boolean(busca || estado || prioridade || cliente || meus);
  const limpar = () => { setBusca(""); setEstado(""); setPrioridade(""); setCliente(""); setMeus(""); };

  return <>
    <Cabecalho icone={Inbox} titulo="Chamados" descricao={equipe ? "Fila de atendimento de todos os clientes." : "Acompanhe seus chamados e os que você acompanha em cópia."}
      acoes={<>
        <Alternador rotulo="Mostrar" valor={lista} mudar={setLista} opcoes={[{ valor: "abertos", rotulo: "Em aberto" }, { valor: "concluidos", rotulo: "Concluídos" }]} />
        <Button render={<Link to="/chamados/novo" />} nativeButton={false}><Plus />Abrir chamado</Button>
      </>} />
    <Erro erro={dados.error} />
    {dados.isPending ? <Carregando /> : <div className="entrar-sobe overflow-hidden rounded-2xl border bg-card shadow-cartao">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <label className="relative w-full lg:w-auto lg:min-w-56 lg:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="pl-9" placeholder="Buscar número, assunto ou pessoa" aria-label="Buscar chamados" value={busca} onChange={e => setBusca(e.target.value)} />
        </label>
        <NativeSelect aria-label="Status" value={estado} onChange={e => setEstado(e.target.value)}>
          <option value="">Todos os status</option>{estados.map(s => <option key={s}>{s}</option>)}
        </NativeSelect>
        {equipe && <>
          <NativeSelect aria-label="Prioridade" value={prioridade} onChange={e => setPrioridade(e.target.value)}>
            <option value="">Todas as prioridades</option>{[...niveis].reverse().map(n => <option key={n}>{n}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Cliente" value={cliente} onChange={e => setCliente(e.target.value)}>
            <option value="">Todos os clientes</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Responsável" value={meus} onChange={e => setMeus(e.target.value)}>
            <option value="">Qualquer responsável</option><option value="meus">Comigo</option><option value="sem">Sem responsável</option><option value="prazo">Prazo estourado</option>
          </NativeSelect>
        </>}
        {filtrando && <Button variant="ghost" onClick={limpar}><X />Limpar</Button>}
        {equipe && lista === "abertos" && <div className="ml-auto"><Alternador rotulo="Ver como" valor={modo} mudar={setModo} opcoes={[{ valor: "lista", rotulo: "Lista" }, { valor: "quadro", rotulo: "Quadro" }]} /></div>}
      </div>
      {!visiveis.length ? <Vazio icone={filtrando ? SearchX : Inbox} titulo={filtrando ? "Nenhum chamado encontrado" : lista === "abertos" ? "Nenhum chamado em aberto" : "Nenhum chamado concluído ainda"}
          texto={filtrando ? "Ajuste ou limpe os filtros para ver mais." : lista === "abertos" && !equipe ? "Precisa de ajuda? Abra um chamado e acompanhe por aqui." : undefined}
          acao={!filtrando && lista === "abertos" && !equipe ? <Button render={<Link to="/chamados/novo" />} nativeButton={false}><Plus />Abrir chamado</Button> : undefined} />
        : equipe && modo === "quadro" && lista === "abertos" ? <Quadro chamados={visiveis} nomes={nomes} />
        : <ul className="divide-y divide-border/70">{visiveis.map(c => <Linha key={c.id} c={c} equipe={equipe} nomes={nomes} />)}</ul>}
      {visiveis.length > 0 && <p className="border-t bg-muted/20 px-4 py-3 text-xs text-muted-foreground">{visiveis.length} {visiveis.length === 1 ? "chamado" : "chamados"}</p>}
    </div>}
  </>;
}

function Linha({ c, equipe, nomes }: { c: ChamadoVisivel; equipe: boolean; nomes: ReturnType<typeof nomesDo> }) {
  return <li>
    <Link to="/chamados/$id" params={{ id: c.id }} className="grid gap-3 px-4 py-3.5 transition-colors hover:bg-accent/40 sm:grid-cols-[auto_1fr_auto] sm:items-center">
      <span className="hidden size-10 place-items-center rounded-xl bg-accent font-mono text-[0.68rem] font-bold text-marca-escura sm:grid">{c.numero.split("-")[0]}</span>
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-muted-foreground">{c.numero}</span>
          <span className="truncate font-semibold">{c.assunto}</span>
          {c.duplicado && <span className="text-xs text-muted-foreground">(duplicado)</span>}
          {c.arquivado && <span className="text-xs text-muted-foreground">(arquivado)</span>}
        </div>
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          {equipe && <span>{nomes.cliente(c.cliente)}</span>}
          <span>{c.nomeSolicitante}</span>
          <span>{nomes.categoria(c.categoria)} · {c.subcategoria}</span>
          {equipe && <span>{c.responsavel ? "com " + nomes.pessoa(c.responsavel) : "sem responsável"}</span>}
          <span>aberto {tempoRelativo(c.abertoEm)}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <MarcaPrazo sla={c.sla} />
        <Prioridade nivel={c.prioridade} />
        <Situacao estado={c.estado} />
      </div>
    </Link>
  </li>;
}

function Quadro({ chamados, nomes }: { chamados: ChamadoVisivel[]; nomes: ReturnType<typeof nomesDo> }) {
  const navegar = useNavigate();
  const colunas = estados.filter(e => e !== "Encerrado" && (chamados.some(c => c.estado === e) || !["Resolvido", "Em triagem", "Aguardando terceiro"].includes(e)));
  return <div className="grid auto-cols-[minmax(250px,1fr)] grid-flow-col gap-3 overflow-x-auto bg-muted/20 p-3 sm:p-4">
    {colunas.map((e: Estado) => {
      const doEstado = chamados.filter(c => c.estado === e);
      return <section key={e} className="grid content-start gap-2 rounded-2xl border bg-muted/50 p-2.5">
        <h2 className="flex items-center justify-between px-1 pb-1 text-sm font-bold">{e}<span className="grid h-5 min-w-5 place-items-center rounded-full bg-card px-1.5 text-xs font-semibold text-muted-foreground ring-1 ring-border">{doEstado.length}</span></h2>
        {doEstado.map(c => <button key={c.id} onClick={() => void navegar({ to: "/chamados/$id", params: { id: c.id } })}
          className="grid cursor-pointer gap-1.5 rounded-xl border bg-card p-3 text-left text-sm shadow-cartao transition hover:-translate-y-0.5 hover:border-marca/40 hover:shadow-elevado">
          <span className="font-mono text-xs text-muted-foreground">{c.numero}</span>
          <span className="line-clamp-2 font-medium">{c.assunto}</span>
          <span className="text-xs text-muted-foreground">{nomes.cliente(c.cliente)} · {c.responsavel ? nomes.pessoa(c.responsavel) : "sem responsável"}</span>
          <span className="flex flex-wrap items-center gap-2"><Prioridade nivel={c.prioridade} /><MarcaPrazo sla={c.sla} /></span>
        </button>)}
      </section>;
    })}
  </div>;
}
