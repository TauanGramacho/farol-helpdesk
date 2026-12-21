import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, Pencil, Plus, Search } from "lucide-react";
import { normalizar, type Artigo } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { nomesDo, useCatalogo } from "@/components/chamados";
import { Cabecalho, Campo, Carregando, dataHora, Erro, Etiqueta, Vazio } from "@/components/comum";
import { useAcao, useConsulta } from "@/lib/api";
import { Pode, usePode } from "@/lib/sessao";

type ArtigoVersao = Artigo & { versao: string };

export function Artigos() {
  const { id } = useSearch({ from: "/artigos" });
  const navegar = useNavigate();
  const lista = useConsulta<ArtigoVersao[]>("artigos");
  const catalogo = useCatalogo();
  const nomes = nomesDo(catalogo.data);
  const editor = usePode("conteudo.editar");
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<ArtigoVersao | "novo" | null>(null);
  const filtrados = useMemo(() => (lista.data ?? []).filter(a => !a.arquivado || editor)
    .filter(a => !busca.trim() || normalizar(a.titulo + " " + a.palavras + " " + a.texto).includes(normalizar(busca.trim()))), [lista.data, busca, editor]);
  const aberto = id ? lista.data?.find(a => a.id === id) : undefined;

  if (aberto) return <article className="grid max-w-3xl gap-6">
    <button className="group flex w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground" onClick={() => void navegar({ to: "/artigos", search: {} })}><ArrowLeft className="size-4 transition group-hover:-translate-x-0.5" />Voltar para a base de conhecimento</button>
    <header className="entrar-sobe flex items-start gap-4">
      <span className="hidden size-12 shrink-0 place-items-center rounded-2xl gradiente-marca text-white shadow-botao sm:grid"><BookOpen className="size-[22px]" /></span>
      <div className="grid gap-1.5"><h1 className="text-2xl font-extrabold tracking-tight md:text-[1.75rem]">{aberto.titulo}</h1>
    <p className="text-sm text-muted-foreground">{aberto.categoria ? nomes.categoria(aberto.categoria) + " · " : ""}{aberto.cliente ? "Só para " + nomes.cliente(aberto.cliente) : "Para todos os clientes"} · atualizado em {dataHora(aberto.alteradoEm)}</p></div>
    </header>
    <div className="entrar-sobe rounded-2xl border bg-card p-6 text-[0.95rem] leading-relaxed whitespace-pre-wrap shadow-cartao">{aberto.texto}</div>
    <Pode permissao="conteudo.editar"><Button variant="outline" className="justify-self-start" onClick={() => setEditando(aberto)}><Pencil />Editar</Button></Pode>
    {editando && <FormArtigo artigo={editando === "novo" ? undefined : editando} fechar={() => setEditando(null)} />}
  </article>;

  return <>
    <Cabecalho icone={BookOpen} titulo="Base de conhecimento" descricao="Respostas para as dúvidas mais comuns. Muitas vezes resolve sem precisar abrir chamado."
      acoes={<Pode permissao="conteudo.editar"><Button onClick={() => setEditando("novo")}><Plus />Novo artigo</Button></Pode>} />
    <div className="relative mb-4 max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input className="pl-9" placeholder="Buscar artigos" aria-label="Buscar artigos" value={busca} onChange={e => setBusca(e.target.value)} />
    </div>
    <Erro erro={lista.error} />
    {lista.isPending ? <Carregando linhas={4} /> : !filtrados.length ? <div className="rounded-2xl border bg-card shadow-cartao"><Vazio icone={BookOpen} titulo={busca.trim() ? "Nenhum artigo encontrado" : "Nenhum artigo ainda"} texto={busca.trim() ? "Tente outras palavras." : undefined} /></div>
      : <ul className="entrar-sobe grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtrados.map(a => <li key={a.id}>
        <button onClick={() => void navegar({ to: "/artigos", search: { id: a.id } })} className="group grid h-full w-full cursor-pointer content-start gap-2 rounded-2xl border bg-card p-5 text-left shadow-cartao transition hover:-translate-y-0.5 hover:border-marca/40 hover:shadow-elevado">
          <span className="flex items-center gap-3 font-bold"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-marca-escura"><BookOpen className="size-4" /></span>{a.titulo}</span>
          <span className="line-clamp-2 text-sm text-muted-foreground">{a.texto}</span>
          <span className="flex flex-wrap gap-1.5 pt-1">
            {a.cliente ? <Etiqueta tom="azul">{nomes.cliente(a.cliente) || "Cliente"}</Etiqueta> : <Etiqueta tom="verde">Todos os clientes</Etiqueta>}
            {!a.publicado && <Etiqueta tom="ambar">Rascunho</Etiqueta>}
            {a.arquivado && <Etiqueta>Arquivado</Etiqueta>}
          </span>
        </button>
      </li>)}</ul>}
    {editando && <FormArtigo artigo={editando === "novo" ? undefined : editando} fechar={() => setEditando(null)} />}
  </>;
}

function FormArtigo({ artigo, fechar }: { artigo?: ArtigoVersao; fechar: () => void }) {
  const catalogo = useCatalogo();
  const salvar = useAcao<ArtigoVersao, Record<string, unknown>>(artigo ? "artigos/" + artigo.id : "artigos", artigo ? "PUT" : "POST");
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    salvar.mutate({
      titulo: f.get("titulo"), texto: f.get("texto"), palavras: f.get("palavras"), categoria: f.get("categoria"), cliente: f.get("cliente"),
      publicado: f.get("publicado") === "on", ...(artigo && { arquivado: f.get("arquivado") === "on", versao: artigo.versao }),
    }, { onSuccess: fechar });
  }
  return <Dialog open onOpenChange={a => { if (!a) fechar(); }}>
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader><DialogTitle>{artigo ? "Editar artigo" : "Novo artigo"}</DialogTitle></DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Título" id="titulo"><Input id="titulo" name="titulo" defaultValue={artigo?.titulo} required maxLength={160} autoFocus /></Campo>
        <Campo rotulo="Texto" id="texto"><Textarea id="texto" name="texto" defaultValue={artigo?.texto} required maxLength={20000} rows={10} /></Campo>
        <Campo rotulo="Palavras-chave" id="palavras" dica="Ajudam a sugerir este artigo na abertura de chamados."><Input id="palavras" name="palavras" defaultValue={artigo?.palavras} maxLength={300} /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Categoria" id="categoria"><NativeSelect id="categoria" name="categoria" className="w-full" defaultValue={artigo?.categoria ?? ""}>
            <option value="">Nenhuma</option>{catalogo.data?.categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect></Campo>
          <Campo rotulo="Quem vê" id="cliente"><NativeSelect id="cliente" name="cliente" className="w-full" defaultValue={artigo?.cliente ?? ""}>
            <option value="">Todos os clientes</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>Só {c.nome}</option>)}</NativeSelect></Campo>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="publicado" defaultChecked={artigo?.publicado ?? true} className="size-4 accent-marca" />Publicado</label>
          {artigo && <label className="flex items-center gap-2"><input type="checkbox" name="arquivado" defaultChecked={artigo.arquivado} className="size-4 accent-marca" />Arquivado</label>}
        </div>
        <Erro erro={salvar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={salvar.isPending}>Salvar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
