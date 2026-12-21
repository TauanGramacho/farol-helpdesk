import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, Lightbulb, MessageSquarePlus } from "lucide-react";
import { niveis, tiposChamado, type ChamadoVisivel, type Nivel, type Sugestao } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Anexos, colarArquivos, formulario } from "@/components/anexos";
import { Estado, nomesDo, useCatalogo } from "@/components/chamados";
import { Cabecalho, Campo, Erro } from "@/components/comum";
import { api, cache, ErroApi } from "@/lib/api";
import { usePessoa, usePode } from "@/lib/sessao";
import { cn } from "@/lib/utils";

const explicacao: Record<Nivel, string> = {
  Baixa: "Dúvida ou ajuste sem pressa",
  Média: "Atrapalha, mas dá para trabalhar",
  Alta: "Impede meu trabalho",
  Crítica: "Sistema parado para muita gente",
};

export function NovoChamado() {
  const eu = usePessoa();
  const equipe = usePode("chamados.atender");
  const catalogo = useCatalogo();
  const navegar = useNavigate();
  const [urgencia, setUrgencia] = useState<Nivel | "">("");
  const [solicitante, setSolicitante] = useState("");
  const [assunto, setAssunto] = useState("");
  const [descricao, setDescricao] = useState("");
  const [categoria, setCategoria] = useState("");
  const [copias, setCopias] = useState<string[]>([]);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [sugestao, setSugestao] = useState<Sugestao>();
  const [erro, setErro] = useState<unknown>();
  const [enviando, setEnviando] = useState(false);
  const nomes = nomesDo(catalogo.data);

  const solicitantes = catalogo.data?.pessoas.filter(p => p.perfil === "solicitante") ?? [];
  const dono = equipe ? solicitantes.find(p => p.email === solicitante) : { email: eu.email, cliente: eu.cliente ?? "" };
  const cliente = catalogo.data?.clientes.find(c => c.id === dono?.cliente);
  const colegas = solicitantes.filter(p => p.cliente === dono?.cliente && p.email !== dono?.email);
  const cat = catalogo.data?.categorias.find(c => c.id === categoria);

  useEffect(() => {
    if (assunto.trim().length < 4 && descricao.trim().length < 10) { setSugestao(undefined); return; }
    const t = setTimeout(() => {
      api<Sugestao>("chamados/sugestoes", "POST", { assunto, descricao, cliente: equipe ? dono?.cliente ?? "" : "" }).then(setSugestao).catch(() => {});
    }, 700);
    return () => clearTimeout(t);
  }, [assunto, descricao, equipe, dono?.cliente]);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const dados = {
      urgenciaDeclarada: urgencia, assunto, descricao, projeto: f.get("projeto") ?? "", servico: f.get("servico") ?? "",
      tipo: f.get("tipo") ?? "", categoria, subcategoria: f.get("subcategoria") ?? "", solicitante: equipe ? solicitante : "", emCopia: copias,
    };
    setEnviando(true);
    setErro(undefined);
    try {
      const c = await api<ChamadoVisivel>("chamados", "POST", formulario(dados, arquivos));
      await cache.invalidateQueries();
      void navegar({ to: "/chamados/$id", params: { id: c.id } });
    } catch (falha) {
      setErro(falha instanceof ErroApi ? falha : new Error("Não foi possível abrir o chamado."));
      setEnviando(false);
    }
  }

  if (!equipe && !eu.cliente) return <Erro erro={new Error("Sua conta não está ligada a um cliente. Fale com o suporte.")} />;

  return <>
    <Cabecalho icone={MessageSquarePlus} titulo="Abrir chamado" descricao={equipe ? "Registre um pedido em nome de um cliente." : "Conte o que está acontecendo. A equipe responde por aqui e por e-mail."} />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form className="entrar-sobe grid content-start gap-6 rounded-2xl border bg-card p-5 shadow-cartao md:p-7" onSubmit={enviar}>
        {equipe && <Campo rotulo="Solicitante" id="solicitante" dica="O chamado fica no nome dessa pessoa, e ela recebe as respostas.">
          <NativeSelect id="solicitante" className="w-full" value={solicitante} onChange={e => { setSolicitante(e.target.value); setCopias([]); }} required>
            <option value="">Escolha…</option>
            {solicitantes.map(p => <option key={p.email} value={p.email}>{p.nome} · {nomes.cliente(p.cliente)}</option>)}
          </NativeSelect>
        </Campo>}
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">Qual a urgência para você?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {niveis.map(n => <label key={n} className={cn("grid cursor-pointer gap-1 rounded-xl border p-3 text-sm shadow-xs transition has-focus-visible:ring-4 has-focus-visible:ring-ring/25",
              urgencia === n ? "border-marca bg-accent/70 ring-1 ring-marca/30" : "bg-card hover:border-input hover:bg-muted/40")}>
              <input type="radio" name="urgencia" value={n} checked={urgencia === n} onChange={() => setUrgencia(n)} className="sr-only" />
              <span className="flex items-center justify-between font-bold">{n}<i className={cn("size-2 rounded-full", ["bg-slate-400", "bg-sky-500", "bg-amber-500", "bg-red-600"][niveis.indexOf(n)])} /></span><span className="text-xs leading-snug text-muted-foreground">{explicacao[n]}</span>
            </label>)}
          </div>
          <button type="button" className="ligacao justify-self-start text-xs" onClick={() => setUrgencia("")}>{urgencia ? "Prefiro não informar" : "Não informar é possível: a equipe avalia."}</button>
        </fieldset>
        <Campo rotulo="Assunto" id="assunto"><Input id="assunto" value={assunto} onChange={e => setAssunto(e.target.value)} required maxLength={160} placeholder="Ex.: Não consigo emitir a nota fiscal" /></Campo>
        <Campo rotulo="Descrição" id="descricao" dica="O que aconteceu, desde quando e quem é afetado. Prints ajudam muito.">
          <Textarea id="descricao" value={descricao} onChange={e => setDescricao(e.target.value)} onPaste={e => colarArquivos(e, f => setArquivos(a => [...a, ...f].slice(0, 10)))}
            required maxLength={8000} rows={7} />
        </Campo>
        <Anexos arquivos={arquivos} mudar={setArquivos} />
        <div className="grid gap-4 sm:grid-cols-2">
          {cliente?.projetos.length ? <Campo rotulo="Projeto" id="projeto">
            <NativeSelect id="projeto" name="projeto" className="w-full" required defaultValue=""><option value="" disabled>Escolha…</option>{cliente.projetos.map(p => <option key={p}>{p}</option>)}</NativeSelect>
          </Campo> : null}
          <Campo rotulo="Serviço ou módulo (opcional)" id="servico"><Input id="servico" name="servico" maxLength={120} placeholder="Ex.: Financeiro, Agendamento" /></Campo>
        </div>
        {colegas.length > 0 && <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Em cópia (opcional)</legend>
          <p className="text-xs text-muted-foreground">Colegas que também vão acompanhar e receber as respostas.</p>
          <div className="flex flex-wrap gap-2">{colegas.map(p => <label key={p.email} className="flex cursor-pointer items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-sm has-checked:border-marca/50 has-checked:bg-accent/60">
            <input type="checkbox" className="size-4 accent-marca" checked={copias.includes(p.email)}
              onChange={e => setCopias(e.target.checked ? [...copias, p.email] : copias.filter(x => x !== p.email))} />{p.nome}
          </label>)}</div>
        </fieldset>}
        <details className="rounded-xl border bg-muted/30 p-4 text-sm">
          <summary className="cursor-pointer font-medium">Tipo e categoria (opcional)</summary>
          <p className="mt-2 text-xs text-muted-foreground">Se você não escolher, o sistema completa sozinho a partir da descrição.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Campo rotulo="Tipo" id="tipo"><NativeSelect id="tipo" name="tipo" className="w-full"><option value="">Automático</option>{tiposChamado.map(t => <option key={t}>{t}</option>)}</NativeSelect></Campo>
            <Campo rotulo="Categoria" id="categoria"><NativeSelect id="categoria" className="w-full" value={categoria} onChange={e => setCategoria(e.target.value)}>
              <option value="">Automática</option>{catalogo.data?.categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect></Campo>
            <Campo rotulo="Subcategoria" id="subcategoria"><NativeSelect id="subcategoria" name="subcategoria" className="w-full" disabled={!cat}>
              <option value="">{cat ? "Automática" : "Escolha a categoria"}</option>{cat?.subcategorias.map(s => <option key={s}>{s}</option>)}</NativeSelect></Campo>
          </div>
        </details>
        <Erro erro={erro} />
        <div className="flex justify-end gap-2 border-t pt-5">
          <Button type="button" variant="outline" onClick={() => void navegar({ to: "/" })}>Cancelar</Button>
          <Button type="submit" disabled={enviando}>{enviando ? "Abrindo…" : "Abrir chamado"}</Button>
        </div>
      </form>
      <aside className="grid content-start gap-4">
        <Card className="entrar-sobe">
          <CardHeader className="border-b"><CardTitle className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-accent text-marca-escura"><Lightbulb className="size-4" /></span>Antes de abrir</CardTitle>
            <CardDescription>Conforme você escreve, mostramos artigos e chamados parecidos.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 text-sm">
            {!sugestao ? <p className="text-muted-foreground">Escreva o assunto e a descrição para ver sugestões.</p> : <>
              <div><p className="text-[0.66rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">Classificação sugerida</p>
                <p>{sugestao.tipo} · {nomes.categoria(sugestao.categoria)} · {sugestao.subcategoria}</p>
                <p className="text-xs text-muted-foreground">{Math.round(sugestao.certeza * 100)}% de certeza</p></div>
              {sugestao.artigos.length > 0 && <div className="grid gap-1"><p className="text-[0.66rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">Artigos que podem resolver</p>
                {sugestao.artigos.map(a => <Link key={a.id} to="/artigos" search={{ id: a.id }} target="_blank" className="flex items-center gap-1.5 font-semibold text-marca-escura hover:underline"><BookOpen className="size-3.5" />{a.titulo}</Link>)}</div>}
              {sugestao.parecidos.length > 0 && <div className="grid gap-1.5"><p className="text-[0.66rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">Chamados parecidos</p>
                {sugestao.parecidos.map(c => <Link key={c.id} to="/chamados/$id" params={{ id: c.id }} className="grid gap-1 rounded-xl border p-3 transition hover:border-marca/40 hover:bg-accent/30">
                  <span className="text-xs text-muted-foreground">{c.numero}</span><span className="font-medium">{c.assunto}</span><Estado estado={c.estado} className="justify-self-start" /></Link>)}</div>}
              {!sugestao.artigos.length && !sugestao.parecidos.length && <p className="text-muted-foreground">Nenhum artigo ou chamado parecido.</p>}
            </>}
          </CardContent>
        </Card>
      </aside>
    </div>
  </>;
}
