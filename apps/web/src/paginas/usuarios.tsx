import { useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Mail, Pencil, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { interno, nomesPerfis, perfis, type Perfil, type Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Cabecalho, Campo, Carregando, ComAvatar, Erro, Etiqueta } from "@/components/comum";
import { nomesDo, useCatalogo } from "@/components/chamados";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabela } from "@/components/tabela";
import { lerFormulario, useAcao, useConsulta } from "@/lib/api";
import { Pode, usePode } from "@/lib/sessao";

export function Usuarios() {
  const lista = useConsulta<Pessoa[]>("usuarios");
  const [editando, setEditando] = useState<Pessoa | "novo" | null>(null);
  const podeEditar = usePode("usuarios.editar");
  const nomes = nomesDo(useCatalogo().data);
  const convidar = useAcao<{ ok: true }, Pessoa>(p => "usuarios/" + encodeURIComponent(p.email) + "/convite");

  const colunas: ColumnDef<Pessoa>[] = [
    { accessorKey: "nome", header: "Pessoa", cell: ({ row }) => <ComAvatar nome={row.original.nome} detalhe={row.original.email} /> },
    { accessorKey: "perfil", header: "Perfil", cell: ({ row }) => <Etiqueta tom={row.original.perfil === "administrador" ? "roxo" : row.original.perfil === "gestor" ? "azul" : row.original.perfil === "atendente" ? "verde" : "cinza"} ponto={false}>{nomesPerfis[row.original.perfil]}</Etiqueta> },
    { id: "vinculo", header: "Cliente ou equipe", enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{row.original.perfil === "solicitante"
      ? [nomes.cliente(row.original.cliente ?? ""), row.original.setor].filter(Boolean).join(" · ") || "—" : (row.original.equipes ?? []).map(nomes.equipe).join(", ") || "—"}</span> },
    { accessorKey: "ativo", header: "Situação", cell: ({ row }) => row.original.ativo ? <Etiqueta tom="verde">Ativo</Etiqueta> : <Etiqueta>Inativo</Etiqueta> },
    { id: "acoes", header: "", enableSorting: false, cell: ({ row }) => podeEditar && <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="Reenviar convite" title="Reenviar convite" disabled={!row.original.ativo || convidar.isPending}
        onClick={() => convidar.mutate(row.original, { onSuccess: () => toast.success("Convite enviado para " + row.original.email) })}><Mail /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="Editar" title="Editar" onClick={() => setEditando(row.original)}><Pencil /></Button>
    </div> },
  ];

  return <>
    <Cabecalho icone={Users} titulo="Usuários" descricao="Quem pode entrar no sistema e o que cada perfil pode fazer." acoes={<Pode permissao="usuarios.editar"><Button onClick={() => setEditando("novo")}><UserPlus />Novo usuário</Button></Pode>} />
    <Erro erro={lista.error ?? convidar.error} />
    {lista.isPending ? <Carregando /> : <Tabela dados={lista.data ?? []} colunas={colunas} busca="Buscar por nome ou e-mail" iconeVazio={Users} vazio="Nenhum usuário ainda" />}
    {editando && <FormUsuario pessoa={editando === "novo" ? undefined : editando} fechar={() => setEditando(null)} />}
  </>;
}

function FormUsuario({ pessoa, fechar }: { pessoa?: Pessoa; fechar: () => void }) {
  const salvar = useAcao<Pessoa & { convite?: boolean }, Record<string, unknown>>(pessoa ? "usuarios/" + encodeURIComponent(pessoa.email) : "usuarios", pessoa ? "PUT" : "POST");
  const catalogo = useCatalogo();
  const [perfil, setPerfil] = useState<Perfil>(pessoa?.perfil ?? "solicitante");
  const marcados = (form: HTMLFormElement, nome: string) => Array.from(form.querySelectorAll<HTMLInputElement>("input[data-grupo='" + nome + "']:checked")).map(i => i.value);
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const dados = Object.fromEntries(Object.entries(lerFormulario(form)).filter(([k]) => !k.startsWith("grupo-")));
    salvar.mutate({ ...dados, equipes: interno(perfil) ? marcados(form, "equipes") : [], clientes: interno(perfil) ? marcados(form, "clientes") : [] }, { onSuccess: r => {
      if (r.convite) toast.success("Convite enviado para " + r.email);
      fechar();
    } });
  }
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{pessoa ? "Editar usuário" : "Novo usuário"}</DialogTitle>
        <DialogDescription>{pessoa ? "Mudar perfil, desativar ou definir senha derruba as sessões abertas da pessoa." : "Deixe a senha vazia para a pessoa receber um convite por e-mail."}</DialogDescription></DialogHeader>
      <form className="grid gap-4" onSubmit={enviar}>
        <Campo rotulo="Nome" id="nome"><Input id="nome" name="nome" defaultValue={pessoa?.nome} required maxLength={120} autoFocus /></Campo>
        <Campo rotulo="E-mail" id="email"><Input id="email" name="email" type="email" defaultValue={pessoa?.email} readOnly={Boolean(pessoa)} required /></Campo>
        <Campo rotulo="Perfil" id="perfil">
          <NativeSelect id="perfil" name="perfil" className="w-full" value={perfil} onChange={e => setPerfil(e.target.value as Perfil)}>
            {perfis.map(p => <option key={p} value={p}>{nomesPerfis[p]}</option>)}
          </NativeSelect>
        </Campo>
        {perfil === "solicitante" ? <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Cliente" id="cliente"><NativeSelect id="cliente" name="cliente" className="w-full" required defaultValue={pessoa?.cliente ?? ""}>
            <option value="" disabled>Escolha…</option>{catalogo.data?.clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect></Campo>
          <Campo rotulo="Setor (opcional)" id="setor"><Input id="setor" name="setor" defaultValue={pessoa?.setor} maxLength={80} /></Campo>
        </div> : <>
          <Grupo titulo="Equipes" itens={catalogo.data?.equipes.map(e => ({ id: e.id, nome: e.nome })) ?? []} grupo="equipes" marcados={pessoa?.equipes} />
          <Grupo titulo="Clientes que atende" dica="Nenhum marcado: atende todos na distribuição automática." itens={catalogo.data?.clientes.map(c => ({ id: c.id, nome: c.nome })) ?? []} grupo="clientes" marcados={pessoa?.clientes} />
        </>}
        <Campo rotulo={pessoa ? "Nova senha (opcional)" : "Senha inicial (opcional)"} id="senha" dica="Pelo menos 12 caracteres. A pessoa troca no primeiro acesso.">
          <Input id="senha" name="senha" type="password" autoComplete="new-password" minLength={12} />
        </Campo>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border bg-muted/30 p-3.5 text-sm"><input type="checkbox" name="ativo" defaultChecked={pessoa?.ativo ?? true} className="size-4 accent-marca" />
          <span className="grid"><b className="font-semibold">Conta ativa</b><span className="text-xs text-muted-foreground">Desmarque para bloquear o acesso sem perder o histórico.</span></span></label>
        <Erro erro={salvar.error} />
        <DialogFooter><Button type="button" variant="outline" onClick={fechar}>Cancelar</Button><Button type="submit" disabled={salvar.isPending}>Salvar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function Grupo({ titulo, dica, itens, grupo, marcados }: { titulo: string; dica?: string; itens: { id: string; nome: string }[]; grupo: string; marcados?: string[] }) {
  return <fieldset className="grid gap-2">
    <legend className="mb-1 text-sm font-medium">{titulo}</legend>
    {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
    <div className="flex flex-wrap gap-2">{itens.map(i => <label key={i.id} className="flex cursor-pointer items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-sm has-checked:border-marca/50 has-checked:bg-accent/60">
      <input type="checkbox" name={"grupo-" + grupo + "-" + i.id} data-grupo={grupo} value={i.id} defaultChecked={marcados?.includes(i.id)} className="size-4 accent-marca" />{i.nome}</label>)}</div>
  </fieldset>;
}
