import { useRef, type ClipboardEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aceitos, tamanho } from "@/components/chamados";

const limite = 100 * 1024 * 1024;

export function colarArquivos(e: ClipboardEvent, adicionar: (f: File[]) => void) {
  const arquivos = Array.from(e.clipboardData.files);
  if (!arquivos.length) return;
  e.preventDefault();
  const agora = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
  adicionar(arquivos.map((f, i) => f.name && f.name !== "image.png" ? f : new File([f], "print-" + agora + (i ? "-" + i : "") + "." + (f.type.split("/")[1] || "png"), { type: f.type })));
}

export function Anexos({ arquivos, mudar }: { arquivos: File[]; mudar: (f: File[]) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const total = arquivos.reduce((s, f) => s + f.size, 0);
  return <div className="grid gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => entrada.current?.click()}><Paperclip />Anexar</Button>
      <span className="text-xs text-muted-foreground">Imagem, PDF, planilha, documento ou vídeo, até 100 MB. Para colar um print, use Ctrl+V no texto.</span>
      <input ref={entrada} type="file" multiple accept={aceitos} className="hidden" aria-label="Escolher arquivos"
        onChange={e => { mudar([...arquivos, ...Array.from(e.target.files ?? [])].slice(0, 10)); e.target.value = ""; }} />
    </div>
    {arquivos.length > 0 && <ul className="flex flex-wrap gap-2">
      {arquivos.map((f, i) => <li key={i} className="flex items-center gap-1.5 rounded-lg border bg-muted/50 py-1 pr-1 pl-2.5 text-xs">
        <span className="max-w-48 truncate">{f.name}</span><span className="text-muted-foreground">{tamanho(f.size)}</span>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={"Tirar " + f.name} onClick={() => mudar(arquivos.filter((_, j) => j !== i))}><X /></Button>
      </li>)}
    </ul>}
    {total > limite && <p className="text-xs text-destructive">Os anexos passam de 100 MB.</p>}
  </div>;
}

export function formulario(dados: unknown, arquivos: File[]) {
  if (!arquivos.length) return dados;
  const f = new FormData();
  f.set("dados", JSON.stringify(dados));
  for (const a of arquivos) f.append("arquivo", a);
  return f;
}
