import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, ClipboardList, Download, FolderKanban, Gauge, Headset, MessageSquareReply, MessageSquareText, MessagesSquare, SlidersHorizontal, Star, Tags, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { niveis, tiposChamado, transicoes, type Anexo, type ChamadoVisivel, type Evento, type Resposta } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Anexos, colarArquivos, formulario } from "@/components/anexos";
import { Estado, MarcaPrazo, nomesDo, Prazo, Prioridade, tamanho, tempoRelativo, Termometro, useCatalogo } from "@/components/chamados";
import { dataHora, Erro, Esqueleto, Etiqueta } from "@/components/comum";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, cache, ErroApi, useAcao, useConsulta } from "@/lib/api";
import { usePessoa, usePode } from "@/lib/sessao";
import { cn } from "@/lib/utils";

export function ChamadoPagina() {
  const { id } = useParams({ from: "/chamados/$id" });
  const chamado = useConsulta<ChamadoVisivel>("chamados/" + id);
  const equipe = usePode("chamados.atender");
  const catalogo = useCatalogo();
  const nomes = nomesDo(catalogo.data);
  if (chamado.isPending) return <div className="grid gap-6" aria-busy="true" aria-label="Carregando"><Esqueleto className="h-5 w-24" /><Esqueleto className="h-48 rounded-3xl" />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]"><Esqueleto className="h-96 rounded-2xl" /><Esqueleto className="h-96 rounded-2xl" /></div></div>;
  if (!chamado.data) return <div className="grid gap-4"><Erro erro={chamado.error} /><Voltar /></div>;
  const c = chamado.data;
  return <div className="grid gap-6">
    <Voltar />
    <section className="entrar-sobe overflow-hidden rounded-3xl border bg-card shadow-cartao">
      <div className="flex min-w-0 items-start gap-4 p-6">
        <span className="hidden size-14 shrink-0 place-items-center rounded-2xl gradiente-marca text-white shadow-botao sm:grid"><MessagesSquare className="size-6" /></span>
        <div className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-bold text-muted-foreground">{c.numero}</span>
            <Estado estado={c.estado} />
            <Prioridade nivel={c.prioridade} />
            <MarcaPrazo sla={c.sla} />
            {c.arquivado && <Etiqueta>Arquivado</Etiqueta>}
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-balance md:text-[1.75rem]">{c.assunto}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {equipe && <><span className="font-semibold text-foreground">{nomes.cliente(c.cliente)}</span><span aria-hidden="true">·</span></>}
            <span>{c.nomeSolicitante}</span><span aria-hidden="true">·</span><span>{c.tipo}</span>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px border-t bg-border lg:grid-cols-4">
        <Metrica rotulo="Aberto" icone={CalendarClock} valor={tempoRelativo(c.abertoEm)} detalhe={dataHora(c.abertoEm)} />
        <Metrica rotulo="Classificação" icone={Tags} valor={nomes.categoria(c.categoria)} detalhe={c.subcategoria} />
        <Metrica rotulo="Projeto" icone={FolderKanban} valor={c.projeto || "—"} detalhe={c.servico || undefined} />
        <Metrica rotulo="Atendimento" icone={Headset} valor={c.responsavel ? (equipe ? nomes.pessoa(c.responsavel) : "Com a equipe") : "Na fila"} detalhe={c.emCopia.length ? c.emCopia.length + " em cópia" : undefined} />
      </div>
    </section>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 content-start gap-6">
        <Bloco titulo="Conversa" icone={MessageSquareText}>
          <div className="grid gap-5">
            <div className="rounded-2xl border bg-muted/30 p-4">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">{c.nomeSolicitante} abriu em {dataHora(c.abertoEm)}</p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.descricao}</p>
            </div>
            <Conversa c={c} />
          </div>
        </Bloco>
        <AcoesSolicitante c={c} />
        {!c.arquivado && c.estado !== "Encerrado" && <Responder c={c} equipe={equipe} />}
      </div>
      <aside className="grid content-start gap-6">{equipe ? <PainelEquipe c={c} /> : <PainelSolicitante c={c} />}</aside>
    </div>
  </div>;
}

function Voltar() {
  return <Link to="/" className="group flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4 transition group-hover:-translate-x-0.5" />Voltar para chamados</Link>;
}

function Metrica({ rotulo, icone: Icone, valor, detalhe }: { rotulo: string; icone: LucideIcon; valor: ReactNode; detalhe?: string }) {
  return <div className="grid content-start gap-1 bg-card p-5">
    <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Icone className="size-3.5" />{rotulo}</span>
    <span className="truncate text-lg font-extrabold tracking-tight">{valor}</span>
    {detalhe && <span className="truncate text-xs text-muted-foreground">{detalhe}</span>}
  </div>;
}

function Bloco({ titulo, icone: Icone, children, className }: { titulo: string; icone: LucideIcon; children: ReactNode; className?: string }) {
  return <Card className={cn("entrar-sobe", className)}>
    <CardHeader className="border-b"><CardTitle className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-accent text-marca-escura"><Icone className="size-4" /></span>{titulo}</CardTitle></CardHeader>
    <CardContent>{children}</CardContent>
  </Card>;
}

function Conversa({ c }: { c: ChamadoVisivel }) {
  const eu = usePessoa();
  const anexo = (id: string) => c.anexos.find(a => a.id === id);
  return <ol className="grid gap-3" aria-label="Conversa e histórico">
    {c.historico.map(h => {
      const fala = h.acao === "Mensagem" || h.acao === "Mensagem automática" || h.acao === "Avaliação";
      if (!fala) return <li key={h.id} className={cn("flex flex-wrap items-baseline gap-x-2 px-2 text-xs text-muted-foreground", h.interno && "italic")}>
        <span className="font-medium text-foreground/80">{h.acao}</span><span className="whitespace-pre-wrap">{h.texto}</span>
        <span>· {h.por} · {dataHora(h.em)}</span>{h.interno && <span className="rounded bg-muted px-1">só a equipe vê</span>}
        {h.anexos?.length ? <ListaAnexos c={c} anexos={h.anexos.map(anexo).filter((a): a is Anexo => Boolean(a))} /> : null}
      </li>;
      const minha = h.autor === eu.email;
      return <li key={h.id} className={cn("grid max-w-[85%] gap-1", minha ? "justify-self-end" : "justify-self-start")}>
        <div className={cn("rounded-2xl px-3.5 py-2.5 text-sm", h.acao === "Mensagem automática" ? "border border-dashed bg-muted/50"
          : minha ? "rounded-br-sm bg-primary text-primary-foreground" : h.cliente ? "rounded-bl-sm border bg-card" : "rounded-bl-sm bg-accent")}>
          {h.texto && <p className="whitespace-pre-wrap">{h.texto}</p>}
          {h.anexos?.length ? <ListaAnexos c={c} anexos={h.anexos.map(anexo).filter((a): a is Anexo => Boolean(a))} claro={minha} /> : null}
        </div>
        <p className={cn("text-xs text-muted-foreground", minha && "text-right")}>{h.acao === "Mensagem automática" ? "Mensagem automática" : h.por}{h.acao === "Avaliação" && " avaliou"} · {dataHora(h.em)}</p>
      </li>;
    })}
  </ol>;
}

function ListaAnexos({ c, anexos, claro }: { c: ChamadoVisivel; anexos: Anexo[]; claro?: boolean }) {
  const rota = (a: Anexo) => "/api/chamados/" + c.id + "/anexos/" + a.id;
  return <ul className="mt-2 flex flex-wrap gap-2">
    {anexos.map(a => <li key={a.id} className="grid gap-1">
      {a.tipo.startsWith("image/") && <a href={rota(a) + "?ver=1"} target="_blank" rel="noreferrer"><img src={rota(a) + "?ver=1"} alt={a.nome} className="max-h-40 max-w-60 rounded-lg border bg-white object-contain" /></a>}
      <a href={rota(a)} download={a.nome} className={cn("inline-flex max-w-60 items-center gap-1 text-xs underline", claro ? "text-primary-foreground" : "text-foreground")}>
        <Download className="size-3.5 shrink-0" /><span className="truncate">{a.nome}</span><span className="opacity-70">({tamanho(a.tamanho)})</span></a>
    </li>)}
  </ul>;
}

function Responder({ c, equipe }: { c: ChamadoVisivel; equipe: boolean }) {
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<unknown>();
  const respostas = useConsulta<Resposta[]>("respostas", equipe);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(undefined);
    try {
      await api("chamados/" + c.id + "/mensagens", "POST", formulario({ texto }, arquivos));
      setTexto("");
      setArquivos([]);
      await cache.invalidateQueries();
    } catch (falha) { setErro(falha instanceof ErroApi ? falha : new Error("Não foi possível enviar.")); }
    setEnviando(false);
  }
  function aoDigitar(valor: string) {
    const atalho = /^\/([a-z0-9-]{2,30})\s$/.exec(valor);
    const r = atalho && respostas.data?.find(x => x.atalho === atalho[1] && x.ativa);
    setTexto(r ? r.texto : valor);
  }
  return <form onSubmit={enviar} className="entrar-sobe grid gap-4 rounded-2xl border bg-card p-5 shadow-cartao">
    <label htmlFor="mensagem" className="flex items-center gap-2.5 text-sm font-bold"><span className="grid size-8 place-items-center rounded-lg bg-accent text-marca-escura"><MessageSquareReply className="size-4" /></span>{equipe ? "Responder ao cliente" : "Escrever para a equipe"}</label>
    <Textarea id="mensagem" rows={4} maxLength={8000} value={texto} onChange={e => aoDigitar(e.target.value)}
      onPaste={e => colarArquivos(e, f => setArquivos(a => [...a, ...f].slice(0, 10)))}
      placeholder={equipe ? "Escreva a resposta. Digite / e o atalho de uma resposta rápida, seguido de espaço." : "Escreva aqui. Para colar um print, use Ctrl+V."} />
    <Anexos arquivos={arquivos} mudar={setArquivos} />
    <Erro erro={erro} />
    <div className="flex flex-wrap items-center justify-between gap-2">
      {equipe && respostas.data?.some(r => r.ativa) ? <NativeSelect aria-label="Resposta rápida" value="" onChange={e => { const r = respostas.data?.find(x => x.id === e.target.value); if (r) setTexto(t => (t ? t + "\n\n" : "") + r.texto); }}>
        <option value="">Respostas rápidas…</option>{respostas.data.filter(r => r.ativa).map(r => <option key={r.id} value={r.id}>{r.titulo} (/{r.atalho})</option>)}
      </NativeSelect> : <span />}
      <Button type="submit" disabled={enviando || (!texto.trim() && !arquivos.length)}><MessageSquareReply />{enviando ? "Enviando…" : "Enviar"}</Button>
    </div>
  </form>;
}

function AcoesSolicitante({ c }: { c: ChamadoVisivel }) {
  const eu = usePessoa();
  const confirmar = useAcao("chamados/" + c.id + "/confirmar");
  const reabrir = useAcao<unknown, { motivo: string }>("chamados/" + c.id + "/reabrir");
  const avaliar = useAcao<unknown, { nota: number; comentario: string }>("chamados/" + c.id + "/avaliar");
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState("");
  const [motivo, setMotivo] = useState("");
  if (c.solicitante !== eu.email) return null;
  if (c.estado === "Resolvido") return <section className="destaque-escuro entrar-sobe grid gap-4 rounded-3xl p-6 shadow-elevado">
    <p className="font-medium">A equipe marcou este chamado como resolvido. Está tudo certo?</p>
    <div className="flex flex-wrap gap-2">
      <Button disabled={confirmar.isPending} onClick={() => confirmar.mutate({ versao: c.versao }, { onSuccess: () => toast.success("Solução confirmada. Obrigado!") })}>Confirmar solução</Button>
      <span className="self-center text-sm text-white/65">Se ainda não resolveu, é só escrever abaixo.</span>
    </div>
    <Erro erro={confirmar.error} />
  </section>;
  if (c.estado !== "Encerrado") return null;
  return <section className="entrar-sobe grid gap-5 rounded-2xl border bg-card p-5 shadow-cartao">
    {c.podeAvaliar && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); avaliar.mutate({ nota, comentario }, { onSuccess: () => toast.success("Avaliação registrada. Obrigado!") }); }}>
      <p className="font-medium">Como foi o atendimento?</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Nota de 1 a 5">
        {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={n + (n === 1 ? " estrela" : " estrelas")} onClick={() => setNota(n)}>
          <Star className={cn("size-7", n <= nota ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} /></button>)}
      </div>
      <Textarea rows={2} maxLength={1000} placeholder="Comentário (opcional)" aria-label="Comentário da avaliação" value={comentario} onChange={e => setComentario(e.target.value)} />
      <Erro erro={avaliar.error} />
      <Button type="submit" className="justify-self-start" disabled={!nota || avaliar.isPending}>Enviar avaliação</Button>
    </form>}
    {c.avaliacao && <p className="text-sm">Sua avaliação: {"★".repeat(c.avaliacao.nota)}{"☆".repeat(5 - c.avaliacao.nota)}</p>}
    {!c.arquivado && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); reabrir.mutate({ motivo }, { onSuccess: () => setMotivo("") }); }}>
      <label htmlFor="motivo" className="text-sm font-medium">O problema voltou?</label>
      <Textarea id="motivo" rows={2} maxLength={2000} placeholder="Conte o que aconteceu para reabrir o chamado." value={motivo} onChange={e => setMotivo(e.target.value)} />
      <Erro erro={reabrir.error} />
      <Button type="submit" variant="outline" className="justify-self-start" disabled={!motivo.trim() || reabrir.isPending}>Reabrir chamado</Button>
    </form>}
  </section>;
}

function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="grid gap-1.5"><span className="text-xs font-semibold text-muted-foreground">{rotulo}</span><div className="text-sm font-medium">{children}</div></div>;
}

function PainelSolicitante({ c }: { c: ChamadoVisivel }) {
  const catalogo = useCatalogo();
  const nomes = nomesDo(catalogo.data);
  return <Bloco titulo="Detalhes" icone={ClipboardList}><div className="grid gap-4">
    <Info rotulo="Status"><Estado estado={c.estado} /></Info>
    <Info rotulo="Classificação">{c.tipo} · {nomes.categoria(c.categoria)} · {c.subcategoria}</Info>
    {c.projeto && <Info rotulo="Projeto">{c.projeto}{c.servico && " · " + c.servico}</Info>}
    <Info rotulo="Atendimento">{c.responsavel ? "Com a equipe de suporte" : "Aguardando a equipe"}</Info>
    <Info rotulo="Aberto em">{dataHora(c.abertoEm)}</Info>
    <Copias c={c} />
  </div></Bloco>;
}

function useCampo(c: ChamadoVisivel) {
  const mudar = useAcao<ChamadoVisivel, { campo: string; valor: string }>(() => "chamados/" + c.id + "/campo", "PATCH");
  return {
    erro: mudar.error, ocupado: mudar.isPending,
    salvar: (campo: string, valor: string) => mudar.mutate({ campo, valor, versao: c.versao } as never, { onSuccess: () => toast.success("Salvo.") }),
  };
}

function PainelEquipe({ c }: { c: ChamadoVisivel }) {
  const catalogo = useCatalogo();
  const nomes = nomesDo(catalogo.data);
  const campo = useCampo(c);
  const outros = useConsulta<ChamadoVisivel[]>("chamados?lista=abertos");
  const cat = catalogo.data?.categorias.find(x => x.id === c.categoria);
  const cliente = catalogo.data?.clientes.find(x => x.id === c.cliente);
  const equipe = catalogo.data?.pessoas.filter(p => p.perfil !== "solicitante") ?? [];
  const bloqueado = c.arquivado || campo.ocupado;
  const Escolha = ({ nome, rotulo, valor, children }: { nome: string; rotulo: string; valor: string; children: ReactNode }) =>
    <NativeSelect aria-label={rotulo} className="w-full" value={valor} disabled={bloqueado} onChange={e => campo.salvar(nome, e.target.value)}>{children}</NativeSelect>;
  return <>
    <Bloco titulo="Urgência e prazos" icone={Gauge}><div className="grid gap-4">
      <Termometro detectada={c.urgenciaDetectada} declarada={c.urgenciaDeclarada} prioridade={c.prioridade} ajustada={c.ajustada} />
      <Escolha nome="prioridade" rotulo="Prioridade" valor={c.prioridade ?? ""}>{niveis.map(n => <option key={n}>{n}</option>)}</Escolha>
      {c.sla && (c.sla.primeiro || c.sla.resolucao) ? <div className="grid gap-1"><Prazo rotulo="Primeiro atendimento" prazo={c.sla.primeiro} /><Prazo rotulo="Resolução" prazo={c.sla.resolucao} />
        <p className="text-xs text-muted-foreground">{c.sla.util ? "Contado em horário útil." : "Contado em horas corridas."}</p></div>
        : <p className="text-xs text-muted-foreground">Sem prazo definido para esta prioridade.</p>}
    </div></Bloco>
    <Bloco titulo="Atendimento" icone={SlidersHorizontal}><div className="grid gap-4">
      <Info rotulo="Status"><Escolha nome="estado" rotulo="Status" valor={c.estado}><option>{c.estado}</option>{transicoes[c.estado].map(s => <option key={s}>{s}</option>)}</Escolha></Info>
      <Info rotulo="Responsável"><Escolha nome="responsavel" rotulo="Responsável" valor={c.responsavel}><option value="">Ninguém</option>{equipe.map(p => <option key={p.email} value={p.email}>{p.nome}</option>)}</Escolha></Info>
      <Info rotulo="Equipe"><Escolha nome="equipe" rotulo="Equipe" valor={c.equipe}><option value="">Nenhuma</option>{catalogo.data?.equipes.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</Escolha></Info>
      <Info rotulo="Tipo"><Escolha nome="tipo" rotulo="Tipo" valor={c.tipo}>{tiposChamado.map(t => <option key={t}>{t}</option>)}</Escolha></Info>
      <Info rotulo={"Categoria" + (c.certeza != null ? " · sugerida com " + Math.round(c.certeza * 100) + "% de certeza" : "")}>
        <Escolha nome="categoria" rotulo="Categoria" valor={c.categoria}>{catalogo.data?.categorias.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</Escolha></Info>
      <Info rotulo="Subcategoria"><Escolha nome="subcategoria" rotulo="Subcategoria" valor={c.subcategoria}>{cat?.subcategorias.map(s => <option key={s}>{s}</option>) ?? <option>{c.subcategoria}</option>}</Escolha></Info>
      {cliente?.projetos.length ? <Info rotulo="Projeto"><Escolha nome="projeto" rotulo="Projeto" valor={c.projeto}>{cliente.projetos.map(p => <option key={p}>{p}</option>)}</Escolha></Info> : null}
      <Info rotulo="Duplicado de"><Escolha nome="duplicado" rotulo="Duplicado de" valor={c.duplicado}><option value="">Não é duplicado</option>
        {outros.data?.filter(x => x.id !== c.id && x.cliente === c.cliente).map(x => <option key={x.id} value={x.id}>{x.numero} · {x.assunto.slice(0, 50)}</option>)}</Escolha></Info>
      <Erro erro={campo.erro} />
    </div></Bloco>
    <Bloco titulo="Solicitante" icone={UserRound}><div className="grid gap-4">
      <Info rotulo="Cliente">{nomes.cliente(c.cliente)}</Info>
      <Info rotulo="Solicitante">{c.nomeSolicitante} <span className="text-muted-foreground">({c.solicitante})</span></Info>
      {c.servico && <Info rotulo="Serviço">{c.servico}</Info>}
      <Copias c={c} />
    </div></Bloco>
  </>;
}

function Copias({ c }: { c: ChamadoVisivel }) {
  const eu = usePessoa();
  const equipe = usePode("chamados.atender");
  const catalogo = useCatalogo();
  const salvar = useAcao<unknown, { emCopia: string[]; versao: string }>("chamados/" + c.id + "/copia", "PUT");
  const [editando, setEditando] = useState(false);
  const pode = (equipe || c.solicitante === eu.email) && !c.arquivado;
  const colegas = catalogo.data?.pessoas.filter(p => p.perfil === "solicitante" && p.cliente === c.cliente && p.email !== c.solicitante) ?? [];
  const nome = (e: string) => catalogo.data?.pessoas.find(p => p.email === e)?.nome ?? e;
  return <Info rotulo="Em cópia">
    {!editando ? <div className="flex flex-wrap items-center gap-2">
      <span>{c.emCopia.length ? c.emCopia.map(nome).join(", ") : "Ninguém"}</span>
      {pode && colegas.length > 0 && <button className="text-xs underline" onClick={() => setEditando(true)}>Mudar</button>}
    </div> : <form className="grid gap-2" onSubmit={e => {
      e.preventDefault();
      const marcados = colegas.filter(p => (e.currentTarget.elements.namedItem(p.email) as HTMLInputElement | null)?.checked).map(p => p.email);
      salvar.mutate({ emCopia: marcados, versao: c.versao }, { onSuccess: () => setEditando(false) });
    }}>
      {colegas.map(p => <label key={p.email} className="flex items-center gap-2"><input type="checkbox" name={p.email} defaultChecked={c.emCopia.includes(p.email)} className="size-4 accent-marca" />{p.nome}</label>)}
      <Erro erro={salvar.error} />
      <div className="flex gap-2"><Button size="sm" type="submit" disabled={salvar.isPending}>Salvar</Button><Button size="sm" type="button" variant="ghost" onClick={() => setEditando(false)}>Cancelar</Button></div>
    </form>}
  </Info>;
}

export type { Evento };
