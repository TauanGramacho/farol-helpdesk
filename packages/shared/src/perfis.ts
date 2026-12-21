export const perfis = ["solicitante", "atendente", "gestor", "administrador"] as const;
export type Perfil = (typeof perfis)[number];

export const nomesPerfis: Record<Perfil, string> = {
  solicitante: "Solicitante",
  atendente: "Atendente",
  gestor: "Gestor",
  administrador: "Administrador",
};

export const permissoes = {
  "chamados.abrir": ["solicitante", "atendente", "gestor", "administrador"],
  "chamados.atender": ["atendente", "gestor", "administrador"],
  "artigos.ver": ["solicitante", "atendente", "gestor", "administrador"],
  "conteudo.editar": ["gestor", "administrador"],
  "indicadores.ver": ["gestor", "administrador"],
  "gestao.ver": ["gestor", "administrador"],
  "cadastros.editar": ["administrador"],
  "usuarios.ver": ["administrador"],
  "usuarios.editar": ["administrador"],
  "auditoria.ver": ["administrador"],
  "clientes.ver": ["administrador"],
  "clientes.editar": ["administrador"],
  "clientes.arquivar": ["administrador"],
  "seguranca.editar": ["administrador"],
} as const satisfies Record<string, readonly Perfil[]>;

export type Permissao = keyof typeof permissoes;

export const equipeInterna: readonly Perfil[] = ["atendente", "gestor", "administrador"];
export const interno = (perfil: Perfil | undefined) => perfil !== undefined && equipeInterna.includes(perfil);

export const alcances = ["desligada", "equipe", "todos"] as const;
export type Alcance = (typeof alcances)[number];
export const nomesAlcances: Record<Alcance, string> = {
  desligada: "Ninguém (cada pessoa decide)",
  equipe: "Equipe interna (atendentes, gestores e administradores)",
  todos: "Todas as contas",
};

export const pode = (perfil: Perfil | undefined, permissao: Permissao) =>
  perfil !== undefined && (permissoes[permissao] as readonly Perfil[]).includes(perfil);
