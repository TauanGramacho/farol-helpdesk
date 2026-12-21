import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Navigate, Outlet, RouterProvider, useRouterState } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import type { Pessoa } from "@codenity/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Casca } from "@/components/casca";
import { Erro, TelaSimples, Vazio } from "@/components/comum";
import { cache, ErroApi, useAcao, useConsulta } from "@/lib/api";
import { ProvedorPessoa } from "@/lib/sessao";
import { Artigos } from "@/paginas/artigos";
import { Auditoria } from "@/paginas/auditoria";
import { ChamadoPagina } from "@/paginas/chamado";
import { Chamados } from "@/paginas/chamados";
import { Gestao } from "@/paginas/gestao";
import { Indicadores } from "@/paginas/indicadores";
import { Notificacoes } from "@/paginas/notificacoes";
import { NovoChamado } from "@/paginas/novo";
import { Clientes } from "@/paginas/clientes";
import { Conta, Redefinir, TrocaSenha } from "@/paginas/conta";
import { Entrada } from "@/paginas/entrada";
import { Seguranca } from "@/paginas/seguranca";
import { Usuarios } from "@/paginas/usuarios";
import logoCodenity from "@/assets/codenity-logo.png";
import "./styles.css";

function Abrindo() {
  return <main className="menu-lateral grid min-h-svh place-items-center">
    <div className="grid justify-items-center gap-5" aria-busy="true" aria-label="Carregando">
      <img src={logoCodenity} alt="" width={282} height={288} className="h-auto w-14 animate-pulse" />
      <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/2 animate-[carrega_1.1s_ease-in-out_infinite] rounded-full bg-marca" /></div>
    </div>
  </main>;
}

function Layout() {
  const caminho = useRouterState({ select: s => s.location.pathname });
  const sessao = useConsulta<Pessoa>("sessao", caminho !== "/redefinir");
  const sair = useAcao("logout");
  if (caminho === "/redefinir") return <Outlet />;
  if (sessao.isPending) return <Abrindo />;
  if (sessao.error instanceof ErroApi && sessao.error.status === 401) return <Entrada cliente={caminho.startsWith("/acesso/") ? caminho.split("/")[2] : undefined}
    aoEntrar={p => { cache.setQueryData(["sessao"], p); if (caminho.startsWith("/acesso/")) void router.navigate({ to: "/" }); }} />;
  if (!sessao.data) return <TelaSimples><Card><CardContent className="grid gap-4"><Erro erro={sessao.error} /><Button onClick={() => void sessao.refetch()}>Tentar de novo</Button></CardContent></Card></TelaSimples>;
  const eu = sessao.data;
  const sairAgora = () => sair.mutate(undefined, { onSuccess: () => cache.clear() });
  if (eu.trocarSenha) return <TelaSimples>
    <Card className="shadow-elevado"><CardHeader><CardTitle className="text-xl">Crie sua senha</CardTitle><CardDescription>Sua senha foi definida por outra pessoa. Escolha uma só sua para continuar.</CardDescription></CardHeader>
      <CardContent className="grid gap-2"><ProvedorPessoa value={eu}><TrocaSenha aoTrocar={() => void sessao.refetch()} /></ProvedorPessoa><Button variant="ghost" onClick={sairAgora}>Sair</Button></CardContent></Card>
  </TelaSimples>;
  return <ProvedorPessoa value={eu}><Casca eu={eu} sair={sairAgora}><Outlet /></Casca></ProvedorPessoa>;
}

function NaoEncontrada() {
  return <div className="rounded-2xl border bg-card shadow-cartao"><Vazio icone={Compass} titulo="Página não encontrada" texto="O endereço pode ter mudado ou não existe mais."
    acao={<Button render={<Link to="/" />} nativeButton={false}>Voltar aos chamados</Button>} /></div>;
}

const textoDe = (v: unknown) => typeof v === "string" && v ? v : undefined;

const raiz = createRootRoute({ component: Layout, notFoundComponent: NaoEncontrada });
const rotas = [
  createRoute({ getParentRoute: () => raiz, path: "/", component: Chamados }),
  createRoute({ getParentRoute: () => raiz, path: "/chamados/novo", component: NovoChamado }),
  createRoute({ getParentRoute: () => raiz, path: "/chamados/$id", component: ChamadoPagina }),
  createRoute({ getParentRoute: () => raiz, path: "/artigos", component: Artigos, validateSearch: (s: Record<string, unknown>): { id?: string } => ({ id: textoDe(s.id) }) }),
  createRoute({ getParentRoute: () => raiz, path: "/indicadores", component: Indicadores }),
  createRoute({ getParentRoute: () => raiz, path: "/gestao", component: Gestao }),
  createRoute({ getParentRoute: () => raiz, path: "/notificacoes", component: Notificacoes }),
  createRoute({ getParentRoute: () => raiz, path: "/clientes", component: Clientes }),
  createRoute({ getParentRoute: () => raiz, path: "/usuarios", component: Usuarios }),
  createRoute({ getParentRoute: () => raiz, path: "/auditoria", component: Auditoria }),
  createRoute({ getParentRoute: () => raiz, path: "/conta", component: Conta }),
  createRoute({ getParentRoute: () => raiz, path: "/seguranca", component: Seguranca }),
  createRoute({ getParentRoute: () => raiz, path: "/acesso/$cliente", component: () => <Navigate to="/" /> }),
  createRoute({ getParentRoute: () => raiz, path: "/redefinir", component: Redefinir }),
];
const router = createRouter({ routeTree: raiz.addChildren(rotas) });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={cache}>
  <TooltipProvider><RouterProvider router={router} /><Toaster position="top-right" richColors={false} /></TooltipProvider>
</QueryClientProvider>);
