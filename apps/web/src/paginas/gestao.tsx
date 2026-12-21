import { useState, type FormEvent, type ReactNode } from "react";
import { MessageSquareQuote, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { niveis, type Configuracoes, type NomeConfiguracao, type Resposta } from "@codenity/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useCatalogo } from "@/components/chamados";
import { Cabecalho, Campo, Carregando, Erro, Vazio } from "@/components/comum";
import { useAcao, useConsulta } from "@/lib/api";
import { usePode } from "@/lib/sessao";
import { cn } from "@/lib/utils";

type Lidas = { [N in NomeConfiguracao]: { valor: Configuracoes[N]; versao: string } };
type Aba = { id: string; rotulo: string; admin?: boolean };
const abas: Aba[] = [
  { id: "mensagens", rotulo: "Mensagens automáticas" }, { id: "prazos", rotulo: "Prazos" }, { id: "respostas", rotulo: "Respostas rápidas" },
  { id: "equipes", rotulo: "Equipes", admin: true }, { id: "categorias", rotulo: "Categorias", admin: true }, { id: "sla", rotulo: "Prazos de atendimento (SLA)", admin: true },
  { id: "horario", rotulo: "Horário e feriados", admin: true }, { id: "distribuicao", rotulo: "Distribuição", admin: true },
];

const identificador = (nome: string) => nome.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";

export function Gestao() {
  const admin = usePode("cadastros.editar");
  const visiveis = abas.filter(a => !a.admin || admin);
  const [aba, setAba] = useState(visiveis[0]!.id);
  const config = useConsulta<Lidas>("configuracoes");
  return <>
    <Cabecalho icone={Settings2} titulo="Regras do atendimento" descricao={admin ? "Regras do atendimento. Toda mudança fica na auditoria." : "Textos e prazos do atendimento. Toda mudança fica na auditoria."} />
    <div className="mb-6 flex w-fit max-w-full flex-wrap gap-1 rounded-xl border bg-muted/70 p-1" role="tablist">
      {visiveis.map(a => <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
        className={cn("h-8 cursor-pointer rounded-lg px-3 text-[0.8rem] font-semibold transition", aba === a.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{a.rotulo}</button>)}
    </div>
    <Erro erro={config.error} />
    {aba === "respostas" ? <Respostas /> : !config.data ? !config.error && <Carregando linhas={4} /> : <div key={aba + config.data[aba as NomeConfiguracao].versao}>
      {aba === "mensagens" && <Mensagens lida={config.data.mensagens} />}
      {aba === "prazos" && <Prazos lida={config.data.prazos} />}
      {aba === "equipes" && <Equipes lida={config.data.equipes} />}
      {aba === "categorias" && <Categorias lida={config.data.categorias} equipes={config.data.equipes.valor} />}
      {aba === "sla" && <Sla lida={config.data.sla} />}
      {aba === "horario" && <Horario lida={config.data.horario} />}
      {aba === "distribuicao" && <Distribuicao lida={config.data.distribuicao} />}
    </div>}
  </>;
}

function useSalvar<N extends NomeConfiguracao>(nome: N, versao: string) {
  const salvar = useAcao<unknown, { valor: Configuracoes[N]; versao: string }>("configuracoes/" + nome, "PUT");
  return { erro: salvar.error, ocupado: salvar.isPending, enviar: (valor: Configuracoes[N]) => salvar.mutate({ valor, versao }, { onSuccess: () => toast.success("Salvo.") }) };
}

function Formulario({ children, salvar, erro, ocupado, ajuda }: { children: ReactNode; salvar: () => void; erro: unknown; ocupado: boolean; ajuda?: string }) {
  return <form className="entrar-sobe grid max-w-4xl gap-5" onSubmit={(e: FormEvent) => { e.preventDefault(); salvar(); }}>
    {ajuda && <p className="rounded-xl border bg-accent/40 px-4 py-3 text-sm leading-relaxed text-accent-foreground">{ajuda}</p>}
    {children}
    <Erro erro={erro} />
    <Button type="submit" className="justify-self-start" disabled={ocupado}>Salvar</Button>
  </form>;
}

function Mensagens({ lida }: { lida: Lidas["mensagens"] }) {
  const [m, setM] = useState(lida.valor);
  const s = useSalvar("mensagens", lida.versao);
  const bloco = (chave: keyof typeof m, titulo: string, ajuda: string) => <fieldset className="grid gap-3 rounded-2xl border bg-card p-5 shadow-cartao">
    <legend className="px-1 text-sm font-bold">{titulo}</legend>
    <p className="text-xs text-muted-foreground">{ajuda}</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={m[chave].ativa} onChange={e => setM({ ...m, [chave]: { ...m[chave], ativa: e.target.checked } })} />Ligada</label>
    {chave === "abertura" && <label className="flex items-center gap-2 text-sm">Enviar depois de
      <Input type="number" min={1} max={1440} className="w-20" value={m.abertura.minutos} onChange={e => setM({ ...m, abertura: { ...m.abertura, minutos: Number(e.target.value) } })} />minutos sem resposta da equipe</label>}
    <Textarea rows={3} maxLength={1000} aria-label={titulo} value={m[chave].texto} onChange={e => setM({ ...m, [chave]: { ...m[chave], texto: e.target.value } })} />
  </fieldset>;
  return <Formulario salvar={() => s.enviar(m)} erro={s.erro} ocupado={s.ocupado} ajuda="Use {nome} para o primeiro nome do solicitante, {numero} para o número e {assunto} para o assunto do chamado.">
    {bloco("abertura", "Ao abrir", "Sai no chat se ninguém da equipe respondeu no tempo definido.")}
    {bloco("resolucao", "Ao resolver", "Sai quando o status muda para Resolvido.")}
    {bloco("lembrete", "Lembrete de confirmação", "Sai antes do encerramento automático, também por e-mail.")}
    {bloco("encerramento", "Encerramento automático", "Sai quando o chamado resolvido é encerrado por falta de resposta.")}
  </Formulario>;
}

function Prazos({ lida }: { lida: Lidas["prazos"] }) {
  const [p, setP] = useState(lida.valor);
  const s = useSalvar("prazos", lida.versao);
  const campo = (chave: keyof typeof p, rotulo: string, dica: string, minimo = 1) => <Campo rotulo={rotulo} id={chave} dica={dica}>
    <Input id={chave} type="number" min={minimo} className="w-28" value={p[chave]} onChange={e => setP({ ...p, [chave]: Number(e.target.value) })} /></Campo>;
  return <Formulario salvar={() => s.enviar(p)} erro={s.erro} ocupado={s.ocupado}>
    <div className="grid gap-4 sm:grid-cols-2">
      {campo("encerrarDias", "Encerrar resolvidos sem resposta (dias)", "O chamado resolvido é encerrado se o cliente não responder.")}
      {campo("lembreteDias", "Lembrete antes do encerramento (dias)", "Zero desliga o lembrete.", 0)}
      {campo("avaliarDias", "Prazo para avaliar (dias)", "Depois de encerrado, o cliente pode dar as estrelas.")}
      {campo("arquivarDias", "Arquivar encerrados depois de (dias)", "Arquivado não pode ser reaberto nem alterado.")}
    </div>
  </Formulario>;
}

function Linhas<T>({ itens, mudar, novo, cabecalho, linha }: { itens: T[]; mudar: (l: T[]) => void; novo: () => T; cabecalho: string[]; linha: (item: T, trocar: (x: Partial<T>) => void) => ReactNode[] }) {
  return <div className="grid gap-2">
    <div className="overflow-x-auto rounded-2xl border bg-card shadow-cartao">
      <table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">{cabecalho.map(c => <th key={c} className="px-3 py-2.5 font-semibold">{c}</th>)}<th /></tr></thead>
        <tbody>{itens.map((item, i) => <tr key={i} className="border-b last:border-0 align-top">
          {linha(item, x => mudar(itens.map((y, j) => j === i ? { ...y, ...x } : y))).map((celula, k) => <td key={k} className="px-3 py-2">{celula}</td>)}
          <td className="px-2 py-2"><Button type="button" variant="ghost" size="icon-sm" aria-label="Tirar" title="Tirar" onClick={() => mudar(itens.filter((_, j) => j !== i))}><Trash2 /></Button></td>
        </tr>)}</tbody>
      </table>
      {!itens.length && <Vazio compacto titulo="Nada cadastrado" texto="Use Acrescentar para criar o primeiro." />}
    </div>
    <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => mudar([...itens, novo()])}><Plus />Acrescentar</Button>
  </div>;
}

function Equipes({ lida }: { lida: Lidas["equipes"] }) {
  const [l, setL] = useState(lida.valor);
  const s = useSalvar("equipes", lida.versao);
  return <Formulario salvar={() => s.enviar(l.map(e => ({ ...e, id: e.id || identificador(e.nome) })))} erro={s.erro} ocupado={s.ocupado}
    ajuda="Equipes organizam a distribuição: cada categoria pode apontar para uma equipe, e cada atendente pode estar em várias.">
    <Linhas itens={l} mudar={setL} novo={() => ({ id: "", nome: "" })} cabecalho={["Nome", "Identificador"]} linha={(e, trocar) => [
      <Input aria-label="Nome da equipe" required maxLength={60} value={e.nome} onChange={x => trocar({ nome: x.target.value })} />,
      <code className="text-xs text-muted-foreground">{e.id || identificador(e.nome)}</code>,
    ]} />
  </Formulario>;
}

function Categorias({ lida, equipes }: { lida: Lidas["categorias"]; equipes: Configuracoes["equipes"] }) {
  const [l, setL] = useState(lida.valor.map(c => ({ ...c, texto: c.subcategorias.join("\n") })));
  const s = useSalvar("categorias", lida.versao);
  return <Formulario salvar={() => s.enviar(l.map(({ texto, ...c }) => ({ ...c, id: c.id || identificador(c.nome), subcategorias: texto.split("\n").map(x => x.trim()).filter(Boolean) })))}
    erro={s.erro} ocupado={s.ocupado} ajuda="Uma subcategoria por linha. A equipe da categoria recebe os chamados dela na distribuição automática.">
    <Linhas itens={l} mudar={setL} novo={() => ({ id: "", nome: "", subcategorias: [], equipe: "", texto: "" })} cabecalho={["Categoria", "Equipe", "Subcategorias"]} linha={(c, trocar) => [
      <div className="grid gap-1"><Input aria-label="Nome da categoria" required maxLength={60} value={c.nome} onChange={x => trocar({ nome: x.target.value })} /><code className="text-xs text-muted-foreground">{c.id || identificador(c.nome)}</code></div>,
      <NativeSelect aria-label="Equipe da categoria" value={c.equipe} onChange={x => trocar({ equipe: x.target.value })}><option value="">Qualquer</option>{equipes.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</NativeSelect>,
      <Textarea aria-label="Subcategorias" rows={3} className="min-w-56" required value={c.texto} onChange={x => trocar({ texto: x.target.value })} />,
    ]} />
  </Formulario>;
}

function Sla({ lida }: { lida: Lidas["sla"] }) {
  const catalogo = useCatalogo();
  const [l, setL] = useState(lida.valor);
  const s = useSalvar("sla", lida.versao);
  return <Formulario salvar={() => s.enviar(l.map((p, i) => ({ ...p, id: p.id || "regra-" + Date.now().toString(36) + i })))} erro={s.erro} ocupado={s.ocupado}
    ajuda="Tempos em minutos. A regra mais específica vence: cliente e projeto, depois só cliente, depois a geral. Deixe a resolução vazia para não ter prazo de resolução.">
    <Linhas itens={l} mudar={setL} novo={() => ({ id: "", cliente: "", projeto: "", prioridade: "Média" as const, primeiro: 240, resolucao: null, util: true })}
      cabecalho={["Cliente", "Projeto", "Prioridade", "1º atendimento (min)", "Resolução (min)", "Horário útil"]} linha={(p, trocar) => [
        <NativeSelect aria-label="Cliente" className="min-w-40" value={p.cliente} onChange={x => trocar({ cliente: x.target.value })}><option value="">Todos</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect>,
        <Input aria-label="Projeto" className="w-32" placeholder="Todos" value={p.projeto} onChange={x => trocar({ projeto: x.target.value })} />,
        <NativeSelect aria-label="Prioridade" className="min-w-28" value={p.prioridade} onChange={x => trocar({ prioridade: x.target.value as never })}>{niveis.map(n => <option key={n}>{n}</option>)}</NativeSelect>,
        <Input aria-label="Primeiro atendimento em minutos" type="number" min={1} required className="w-24" value={p.primeiro} onChange={x => trocar({ primeiro: Number(x.target.value) })} />,
        <Input aria-label="Resolução em minutos" type="number" min={1} className="w-24" placeholder="Sem prazo" value={p.resolucao ?? ""} onChange={x => trocar({ resolucao: x.target.value ? Number(x.target.value) : null })} />,
        <input aria-label="Contar só horário útil" type="checkbox" className="mt-2 size-4 accent-marca" checked={p.util} onChange={x => trocar({ util: x.target.checked })} />,
      ]} />
  </Formulario>;
}

const dias = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function Horario({ lida }: { lida: Lidas["horario"] }) {
  const [h, setH] = useState(lida.valor);
  const [feriados, setFeriados] = useState(lida.valor.feriados.join("\n"));
  const s = useSalvar("horario", lida.versao);
  return <Formulario salvar={() => s.enviar({ ...h, feriados: feriados.split(/\s+/).filter(Boolean) })} erro={s.erro} ocupado={s.ocupado}
    ajuda="Os prazos marcados como horário útil só contam neste expediente, no horário de Brasília.">
    <div className="flex flex-wrap gap-4">
      <Campo rotulo="Início" id="inicio"><Input id="inicio" type="time" value={h.inicio} onChange={e => setH({ ...h, inicio: e.target.value })} /></Campo>
      <Campo rotulo="Fim" id="fim"><Input id="fim" type="time" value={h.fim} onChange={e => setH({ ...h, fim: e.target.value })} /></Campo>
    </div>
    <fieldset className="flex flex-wrap gap-3"><legend className="mb-1.5 text-sm font-medium">Dias de atendimento</legend>
      {dias.map((d, i) => <label key={d} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={h.dias.includes(i)}
        onChange={e => setH({ ...h, dias: e.target.checked ? [...h.dias, i].sort() : h.dias.filter(x => x !== i) })} />{d}</label>)}
    </fieldset>
    <Campo rotulo="Feriados" id="feriados" dica="Um por linha, no formato AAAA-MM-DD."><Textarea id="feriados" rows={5} className="max-w-xs font-mono" value={feriados} onChange={e => setFeriados(e.target.value)} /></Campo>
  </Formulario>;
}

function Distribuicao({ lida }: { lida: Lidas["distribuicao"] }) {
  const catalogo = useCatalogo();
  const [d, setD] = useState(lida.valor);
  const s = useSalvar("distribuicao", lida.versao);
  const equipe = catalogo.data?.pessoas.filter(p => p.perfil !== "solicitante") ?? [];
  return <Formulario salvar={() => s.enviar(d)} erro={s.erro} ocupado={s.ocupado}
    ajuda="As regras valem primeiro, na ordem. Sem regra, a distribuição automática escolhe o atendente da equipe da categoria com menos chamados em aberto, respeitando os clientes que ele atende.">
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-marca" checked={d.automatica} onChange={e => setD({ ...d, automatica: e.target.checked })} />Distribuição automática ligada</label>
    <Linhas itens={d.regras} mudar={regras => setD({ ...d, regras })} novo={() => ({ cliente: "", urgencia: "" as const, responsavel: equipe[0]?.email ?? "" })}
      cabecalho={["Cliente", "Prioridade", "Vai para"]} linha={(r, trocar) => [
        <NativeSelect aria-label="Cliente" className="min-w-40" value={r.cliente} onChange={x => trocar({ cliente: x.target.value })}><option value="">Todos</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect>,
        <NativeSelect aria-label="Prioridade" className="min-w-28" value={r.urgencia} onChange={x => trocar({ urgencia: x.target.value as never })}><option value="">Todas</option>{niveis.map(n => <option key={n}>{n}</option>)}</NativeSelect>,
        <NativeSelect aria-label="Responsável" className="min-w-40" value={r.responsavel} onChange={x => trocar({ responsavel: x.target.value })}>{equipe.map(p => <option key={p.email} value={p.email}>{p.nome}</option>)}</NativeSelect>,
      ]} />
  </Formulario>;
}

type RespostaVersao = Resposta & { versao: string };

function Respostas() {
  const lista = useConsulta<RespostaVersao[]>("respostas");
  const [editando, setEditando] = useState<RespostaVersao | "nova" | null>(null);
  return <div className="grid max-w-4xl gap-3">
    <p className="text-sm text-muted-foreground">A equipe usa no chat do chamado: pela lista ou digitando / e o atalho, seguido de espaço.</p>
    <Erro erro={lista.error} />
    <ul className="grid gap-3">{lista.data?.map(r => <li key={r.id} className="flex items-start justify-between gap-3 rounded-2xl border bg-card p-4 shadow-cartao">
      <div className="min-w-0"><p className="font-medium">{r.titulo} <code className="text-xs text-muted-foreground">/{r.atalho}</code> {!r.ativa && <Badge variant="secondary">desligada</Badge>}</p>
        <p className="line-clamp-2 text-sm text-muted-foreground">{r.texto}</p></div>
      <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setEditando(r)}><Pencil /></Button>
    </li>)}</ul>
    {lista.data && !lista.data.length && <div className="rounded-2xl border bg-card shadow-cartao"><Vazio icone={MessageSquareQuote} titulo="Nenhuma resposta rápida ainda" texto="Crie textos prontos para a equipe usar no chat." /></div>}
    <Button className="justify-self-start" onClick={() => setEditando("nova")}><Plus />Nova resposta</Button>
    {editando && <FormResposta resposta={editando === "nova" ? undefined : editando} fechar={() => setEditando(null)} />}
  </div>;
}

function FormResposta({ resposta, fechar }: { resposta?: RespostaVersao; fechar: () => void }) {
  const salvar = useAcao<unknown, Record<string, unknown>>(resposta ? "respostas/" + resposta.id : "respostas", resposta ? "PUT" : "POST");
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    salvar.mutate({ titulo: f.get("titulo"), atalho: f.get("atalho"), texto: f.get("texto"), ativa: f.get("ativa") === "on", ...(resposta && { versao: resposta.versao }) }, { onSuccess: fechar });
  }
  return <Dialog open onOpenChange={a => { if (!a) fechar(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{resposta ? "Editar resposta rápida" : "Nova resposta rápida"}</DialogTitle></DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Título" id="titulo"><Input id="titulo" name="titulo" required maxLength={80} defaultValue={resposta?.titulo} autoFocus /></Campo>
        <Campo rotulo="Atalho" id="atalho" dica="Letras minúsculas, números e hífen."><Input id="atalho" name="atalho" required pattern="[a-z0-9-]{2,30}" defaultValue={resposta?.atalho} /></Campo>
        <Campo rotulo="Texto" id="texto"><Textarea id="texto" name="texto" required maxLength={4000} rows={5} defaultValue={resposta?.texto} /></Campo>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ativa" defaultChecked={resposta?.ativa ?? true} className="size-4 accent-marca" />Ligada</label>
        <Erro erro={salvar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={salvar.isPending}>Salvar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
