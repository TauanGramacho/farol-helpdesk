import type { Perfil } from "./perfis";
import type { Estado, Nivel, OrigemDeteccao, TipoChamado } from "./chamados";

export type Pessoa = {
  id: string;
  email: string;
  nome: string;
  perfil: Perfil;
  ativo: boolean;
  setor?: string;
  cliente?: string;
  equipes?: string[];
  clientes?: string[];
  trocarSenha?: boolean;
  duasEtapas?: boolean;
};

export type Cliente = {
  id: string;
  nome: string;
  sigla: string;
  projetos: string[];
  documento: string;
  email: string;
  telefone: string;
  observacoes: string;
  titulo?: string;
  frase?: string;
  cor?: string;
  logo?: string;
  arquivado: boolean;
  criadoEm: string;
  criadoPor: string;
  alteradoEm: string;
  alteradoPor: string;
};

export type Marca = { id: string; nome: string; titulo: string; frase: string; cor: string; logo: boolean };

export type Desafio = { duasEtapas: true; desafio: string; destino: string };

export type DuasEtapas = { disponivel: boolean; exigida: boolean; ativa: boolean };

export type Versao<T> = { tx: string; valor: T | null; removido: boolean };

export type Auditoria = {
  id: string;
  acao: string;
  alvo: string;
  por: string;
  em: string;
  mudancas: { campo: string; antes: string; depois: string }[];
};

export type Equipe = { id: string; nome: string };

export type Categoria = { id: string; nome: string; subcategorias: string[]; equipe: string };

export type Horario = { inicio: string; fim: string; dias: number[]; feriados: string[] };

export type Politica = { id: string; cliente: string; projeto: string; prioridade: Nivel; primeiro: number; resolucao: number | null; util: boolean };

export type RegraDistribuicao = { cliente: string; urgencia: Nivel | ""; responsavel: string };
export type Distribuicao = { automatica: boolean; regras: RegraDistribuicao[] };

export type MensagemAutomatica = { ativa: boolean; texto: string };
export type Mensagens = {
  abertura: MensagemAutomatica & { minutos: number };
  resolucao: MensagemAutomatica;
  lembrete: MensagemAutomatica;
  encerramento: MensagemAutomatica;
};

export type Prazos = { encerrarDias: number; lembreteDias: number; avaliarDias: number; arquivarDias: number };

export type Configuracoes = {
  equipes: Equipe[];
  categorias: Categoria[];
  sla: Politica[];
  horario: Horario;
  distribuicao: Distribuicao;
  mensagens: Mensagens;
  prazos: Prazos;
};
export type NomeConfiguracao = keyof Configuracoes;

export type Deteccao = { nivel: Nivel; origem: OrigemDeteccao; confianca: number | null };

export type Evento = {
  id: string;
  em: string;
  por: string;
  autor: string;
  acao: string;
  texto: string;
  anexos?: string[];
  cliente?: boolean;
  interno?: boolean;
};

export type Anexo = { id: string; nome: string; tipo: string; tamanho: number; em: string; por: string };

export type Avaliacao = { nota: number; comentario: string; em: string };

export type Chamado = {
  id: string;
  numero: string;
  cliente: string;
  solicitante: string;
  nomeSolicitante: string;
  abertoPor: string;
  emCopia: string[];
  assunto: string;
  descricao: string;
  projeto: string;
  servico: string;
  tipo: TipoChamado;
  categoria: string;
  subcategoria: string;
  certeza: number | null;
  urgenciaDeclarada?: Nivel;
  urgenciaDetectada: Deteccao;
  prioridade: Nivel;
  ajustada?: boolean;
  estado: Estado;
  equipe: string;
  responsavel: string;
  duplicado: string;
  abertoEm: string;
  atualizadoEm: string;
  primeiroEm?: string;
  resolvidoEm?: string;
  encerradoEm?: string;
  reaberturas: number;
  avaliacao?: Avaliacao;
  arquivado: boolean;
  automaticas: string[];
  alertas: string[];
  historico: Evento[];
  anexos: Anexo[];
};

export type Sla = {
  politica: string | null;
  util: boolean;
  primeiro: { limite: number; usado: number; situacao: SituacaoPrazo } | null;
  resolucao: { limite: number; usado: number; situacao: SituacaoPrazo } | null;
};
export type SituacaoPrazo = "no-prazo" | "atencao" | "estourado" | "cumprido";

export type ChamadoVisivel = Omit<Chamado, "urgenciaDetectada" | "prioridade" | "ajustada" | "certeza" | "alertas" | "automaticas"> & Partial<Pick<Chamado, "urgenciaDetectada" | "prioridade" | "ajustada" | "certeza">> & {
  versao: string;
  sla?: Sla;
  podeAvaliar?: boolean;
};

export type Artigo = {
  id: string;
  titulo: string;
  texto: string;
  palavras: string;
  categoria: string;
  cliente: string;
  publicado: boolean;
  arquivado: boolean;
  alteradoEm: string;
  alteradoPor: string;
};

export type Resposta = { id: string; titulo: string; texto: string; atalho: string; ativa: boolean; alteradoEm: string; alteradoPor: string };

export type Notificacao = { id: string; em: string; chamado: string; numero: string; texto: string; lida: boolean };

export type Catalogo = {
  categorias: Categoria[];
  equipes: Equipe[];
  clientes: { id: string; nome: string; sigla: string; projetos: string[] }[];
  pessoas: { email: string; nome: string; perfil: Perfil; cliente: string; equipes: string[] }[];
  ia: boolean;
};

export type Sugestao = {
  tipo: TipoChamado;
  categoria: string;
  subcategoria: string;
  certeza: number;
  urgencia: Nivel;
  artigos: { id: string; titulo: string }[];
  parecidos: { id: string; numero: string; assunto: string; estado: Estado }[];
};

export type Indicadores = {
  total: number;
  abertos: number;
  resolvidos: number;
  reabertos: number;
  semResponsavel: number;
  porEstado: [string, number][];
  porPrioridade: [string, number][];
  porCategoria: [string, number][];
  porCliente: [string, number][];
  porTipo: [string, number][];
  porResponsavel: { responsavel: string; abertos: number; resolvidos: number }[];
  tempoPrimeiro: number | null;
  tempoResolucao: number | null;
  slaCumprido: number | null;
  avaliacao: number | null;
  avaliacoes: number;
};
