import { duracao, niveis, textoDeteccao, type Catalogo, type Deteccao, type Estado, type Nivel, type Sla, type SituacaoPrazo } from "@codenity/shared";
import { Signal, Timer } from "lucide-react";
import { Etiqueta, type Tom } from "@/components/comum";
import { cn } from "@/lib/utils";
import { useConsulta } from "@/lib/api";

const tonsEstado: Record<Estado, Tom> = {
  Aberto: "azul", "Em triagem": "roxo", "Em atendimento": "verde", "Aguardando solicitante": "ambar",
  "Aguardando terceiro": "ambar", Resolvido: "verde", Encerrado: "cinza",
};

export function Estado({ estado, className }: { estado: Estado; className?: string }) {
  return <Etiqueta tom={tonsEstado[estado]} className={className}>{estado}</Etiqueta>;
}

const tonsNivel: Record<Nivel, Tom> = { Baixa: "cinza", Média: "azul", Alta: "ambar", Crítica: "vermelho" };

export function Prioridade({ nivel }: { nivel?: Nivel }) {
  if (!nivel) return null;
  return <Etiqueta tom={tonsNivel[nivel]} ponto={false} className="gap-1"><Signal className="size-3" aria-hidden="true" />{nivel}</Etiqueta>;
}

export function Termometro({ detectada, declarada, prioridade, ajustada }: { detectada?: Deteccao; declarada?: Nivel; prioridade?: Nivel; ajustada?: boolean }) {
  if (!prioridade) return null;
  const posicao = niveis.indexOf(prioridade);
  return <div className="grid gap-2">
    <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={1} aria-valuemax={4} aria-valuenow={posicao + 1} aria-label={"Prioridade " + prioridade}>
      {niveis.map((n, i) => <span key={n} className={cn("flex-1 border-r border-background last:border-0", i <= posicao ? ["bg-slate-400", "bg-sky-500", "bg-amber-500", "bg-red-600"][posicao] : "")} />)}
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>Prioridade <b className="text-foreground">{prioridade}</b>{ajustada && " · ajustada pela equipe"}</span>
      {detectada && <span>Detectada: {textoDeteccao(detectada)}</span>}
      <span>Informada: {declarada ?? "não informada"}</span>
    </div>
  </div>;
}

const coresPrazo: Record<SituacaoPrazo, string> = {
  "no-prazo": "text-emerald-700", atencao: "text-amber-700", estourado: "text-red-700 font-semibold", cumprido: "text-muted-foreground",
};
const nomesPrazo: Record<SituacaoPrazo, string> = { "no-prazo": "no prazo", atencao: "perto do limite", estourado: "estourado", cumprido: "cumprido" };

export function Prazo({ rotulo, prazo }: { rotulo: string; prazo: Sla["primeiro"] }) {
  if (!prazo) return null;
  return <div className="text-xs"><span className="text-muted-foreground">{rotulo}: </span>
    <span className={coresPrazo[prazo.situacao]}>{duracao(prazo.usado)} de {duracao(prazo.limite)} · {nomesPrazo[prazo.situacao]}</span></div>;
}

export function situacaoSla(sla?: Sla): SituacaoPrazo | undefined {
  const lista = [sla?.primeiro?.situacao, sla?.resolucao?.situacao];
  return lista.includes("estourado") ? "estourado" : lista.includes("atencao") ? "atencao" : undefined;
}

export function MarcaPrazo({ sla }: { sla?: Sla }) {
  const s = situacaoSla(sla);
  if (!s) return null;
  return <Etiqueta tom={s === "estourado" ? "vermelho" : "ambar"} className="gap-1" ponto={false}><Timer className="size-3" aria-hidden="true" />{s === "estourado" ? "Prazo estourado" : "Prazo perto do limite"}</Etiqueta>;
}

export const useCatalogo = () => useConsulta<Catalogo>("catalogo");

export function nomesDo(catalogo: Catalogo | undefined) {
  return {
    cliente: (id: string) => catalogo?.clientes.find(c => c.id === id)?.nome ?? "",
    categoria: (id: string) => catalogo?.categorias.find(c => c.id === id)?.nome ?? id,
    equipe: (id: string) => catalogo?.equipes.find(e => e.id === id)?.nome ?? id,
    pessoa: (email: string) => catalogo?.pessoas.find(p => p.email === email)?.nome ?? email,
  };
}

export const tamanho = (bytes: number) => bytes < 1024 ? bytes + " B" : bytes < 1048576 ? Math.round(bytes / 1024) + " KB" : (bytes / 1048576).toFixed(1).replace(".", ",") + " MB";

export const tempoRelativo = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return "há " + min + " min";
  if (min < 1440) return "há " + Math.floor(min / 60) + " h";
  const d = Math.floor(min / 1440);
  return d === 1 ? "ontem" : "há " + d + " dias";
};

export const aceitos = ".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.mp4,.webm,.mov,.docx,.xlsx,.pptx";
