import type { Artigo, Categoria, Chamado, Configuracoes, Deteccao, Horario, Politica, Sla, SituacaoPrazo } from "./tipos";

export const estados = ["Aberto", "Em triagem", "Em atendimento", "Aguardando solicitante", "Aguardando terceiro", "Resolvido", "Encerrado"] as const;
export type Estado = (typeof estados)[number];

export const transicoes: Record<Estado, readonly Estado[]> = {
  Aberto: ["Em triagem", "Em atendimento", "Aguardando solicitante", "Aguardando terceiro", "Resolvido"],
  "Em triagem": ["Em atendimento", "Aguardando solicitante", "Aguardando terceiro", "Resolvido"],
  "Em atendimento": ["Aguardando solicitante", "Aguardando terceiro", "Resolvido"],
  "Aguardando solicitante": ["Em atendimento", "Aguardando terceiro", "Resolvido"],
  "Aguardando terceiro": ["Em atendimento", "Aguardando solicitante", "Resolvido"],
  Resolvido: ["Em atendimento", "Encerrado"],
  Encerrado: ["Em atendimento"],
};

export const niveis = ["Baixa", "Média", "Alta", "Crítica"] as const;
export type Nivel = (typeof niveis)[number];

export const tiposChamado = ["Incidente", "Requisição", "Dúvida", "Bug"] as const;
export type TipoChamado = (typeof tiposChamado)[number];

export const origensDeteccao = ["regras", "ia"] as const;
export type OrigemDeteccao = (typeof origensDeteccao)[number];

export const concluido = (estado: Estado) => estado === "Resolvido" || estado === "Encerrado";

export const prioridadeDe = (detectada: Nivel, declarada?: Nivel): Nivel => {
  if (!declarada) return detectada;
  const media = Math.ceil((niveis.indexOf(detectada) + niveis.indexOf(declarada)) / 2);
  return niveis[Math.max(media, detectada === "Crítica" ? 2 : 0)]!;
};

export const textoDeteccao = (d: Deteccao) => d.nivel + (d.origem === "regras" ? " pelas regras do sistema" : " pela classificação automática")
  + (d.confianca === null ? "" : " (" + Math.round(d.confianca * 100) + "% de certeza)");

export const configuracoesPadrao: Configuracoes = {
  equipes: [{ id: "suporte", nome: "Suporte" }],
  categorias: [
    { id: "acesso", nome: "Acesso", subcategorias: ["Acesso ao sistema", "Redefinição de senha", "Permissões"], equipe: "" },
    { id: "sistema", nome: "Sistema", subcategorias: ["Erro", "Sistema fora do ar", "Lentidão", "Configuração"], equipe: "" },
    { id: "orientacao", nome: "Orientação", subcategorias: ["Como usar", "Dúvida sobre funcionalidade"], equipe: "" },
    { id: "dados", nome: "Dados", subcategorias: ["Correção de dados", "Importação ou exportação", "Relatórios"], equipe: "" },
    { id: "banco-dados", nome: "Banco de dados", subcategorias: ["Consulta", "Desempenho", "Backup e restauração"], equipe: "" },
    { id: "integracao", nome: "Integração", subcategorias: ["Integração com outro sistema", "API", "Arquivos e remessas"], equipe: "" },
    { id: "servidores", nome: "Servidores", subcategorias: ["Hospedagem", "Domínio e certificado", "E-mail"], equipe: "" },
    { id: "seguranca", nome: "Segurança", subcategorias: ["Incidente de segurança", "Vulnerabilidade", "LGPD"], equipe: "" },
  ],
  sla: [
    { id: "padrao-critica", cliente: "", projeto: "", prioridade: "Crítica", primeiro: 30, resolucao: 240, util: false },
    { id: "padrao-alta", cliente: "", projeto: "", prioridade: "Alta", primeiro: 60, resolucao: 480, util: true },
    { id: "padrao-media", cliente: "", projeto: "", prioridade: "Média", primeiro: 240, resolucao: 1440, util: true },
    { id: "padrao-baixa", cliente: "", projeto: "", prioridade: "Baixa", primeiro: 480, resolucao: null, util: true },
  ],
  horario: { inicio: "08:00", fim: "18:00", dias: [1, 2, 3, 4, 5], feriados: [] },
  distribuicao: { automatica: true, regras: [] },
  mensagens: {
    abertura: { ativa: true, minutos: 5, texto: "Olá, {nome}! Recebemos seu chamado {numero}. Ele já está com a equipe e em breve alguém responde por aqui. Se lembrar de mais algum detalhe, é só escrever neste chamado." },
    resolucao: { ativa: true, texto: "Olá, {nome}! Marcamos o chamado {numero} como resolvido. Se estiver tudo certo, confirme a solução. Se o problema continuar, é só responder aqui." },
    lembrete: { ativa: true, texto: "Olá, {nome}! O chamado {numero} está resolvido e aguarda sua confirmação. Se não houver resposta, ele será encerrado automaticamente." },
    encerramento: { ativa: true, texto: "O chamado {numero} foi encerrado automaticamente porque não recebemos resposta. Se precisar, é só reabrir." },
  },
  prazos: { encerrarDias: 15, lembreteDias: 1, avaliarDias: 7, arquivarDias: 30 },
};

export const preencher = (texto: string, c: Pick<Chamado, "numero" | "nomeSolicitante" | "assunto">) =>
  texto.replaceAll("{nome}", c.nomeSolicitante.split(" ")[0] ?? "").replaceAll("{numero}", c.numero).replaceAll("{assunto}", c.assunto);

export const normalizar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const vazias = new Set(["para", "como", "esta", "estao", "mais", "quando", "porque", "pois", "isso", "esse", "essa", "este", "desde", "hoje", "ainda",
  "sobre", "entre", "depois", "antes", "muito", "pouco", "todos", "todas", "tudo", "nada", "algum", "alguma", "minha", "nosso", "nossa", "voces", "favor",
  "preciso", "consigo", "conseguimos", "aparece", "sistema"]);

export const palavras = (t: string) => new Set(normalizar(t).split(/[^a-z0-9]+/).filter(p => p.length >= 4 && !vazias.has(p)));

export function semelhanca(a: string, b: string) {
  const x = palavras(a), y = palavras(b);
  if (!x.size || !y.size) return 0;
  let comum = 0;
  for (const p of x) if (y.has(p)) comum++;
  return comum / Math.min(x.size, y.size);
}

type Regra = { termos: string[]; peso?: number };
const tem = (texto: string, termos: string[]) => termos.filter(t => texto.includes(t)).length;

const urgencias: [Nivel, Regra][] = [
  ["Crítica", { termos: ["fora do ar", "caiu", "parado", "parada", "ninguem consegue", "ninguem entra", "todos os usuarios", "toda a equipe", "producao", "invadid", "vazamento", "ransomware", "faturamento", "nao emite", "perda de dados", "atendimento ao publico"] }],
  ["Alta", { termos: ["erro", "nao consigo", "nao funciona", "urgente", "bloquead", "falha", "travad", "travou", "impede", "impedindo", "nao abre", "nao salva", "prazo", "500"] }],
  ["Média", { termos: ["lento", "lentidao", "intermitente", "as vezes", "incorret", "errad", "demora", "problema", "diferente"] }],
  ["Baixa", { termos: ["duvida", "como faco", "como exporto", "como", "sugestao", "melhoria", "desalinhad", "quando puder", "orientacao", "gostaria"] }],
];

export function detectarUrgencia(assunto: string, descricao: string): Deteccao {
  const texto = normalizar(assunto + " " + descricao);
  const pontos = urgencias.map(([nivel, r]) => [nivel, tem(texto, r.termos)] as const);
  const critica = pontos[0]![1], alta = pontos[1]![1];
  let nivel: Nivel = "Média";
  if (critica >= 2 || (critica >= 1 && alta >= 1)) nivel = "Crítica";
  else if (critica === 1 || alta >= 1) nivel = "Alta";
  else if (pontos[2]![1] >= 1) nivel = "Média";
  else if (pontos[3]![1] >= 1) nivel = "Baixa";
  const total = pontos.reduce((s, [, n]) => s + n, 0);
  return { nivel, origem: "regras", confianca: total ? Math.min(0.9, 0.5 + total * 0.1) : 0.4 };
}

const regrasCategorias: Record<string, { termos: string[]; sub: [string, string[]][] }> = {
  acesso: { termos: ["senha", "login", "acesso", "acessar", "entrar", "permissao", "usuario", "bloquead", "logar"],
    sub: [["Redefinição de senha", ["senha"]], ["Permissões", ["permissao", "perfil", "liberar"]]] },
  sistema: { termos: ["erro", "falha", "bug", "tela", "botao", "lento", "lentidao", "fora do ar", "travad", "travou", "caiu", "nao funciona", "nao abre", "nao salva", "500"],
    sub: [["Sistema fora do ar", ["fora do ar", "caiu", "ninguem"]], ["Lentidão", ["lento", "lentidao", "demora"]], ["Configuração", ["configur", "parametr"]]] },
  orientacao: { termos: ["como", "duvida", "ajuda", "orientacao", "onde fica", "tutorial", "explicar"], sub: [["Dúvida sobre funcionalidade", ["funcionalidade", "funciona o"]]] },
  dados: { termos: ["relatorio", "planilha", "exportar", "exporto", "importar", "cadastro", "dados", "corrigir", "lancamento"],
    sub: [["Relatórios", ["relatorio"]], ["Importação ou exportação", ["export", "import", "planilha"]]] },
  "banco-dados": { termos: ["banco de dados", "consulta", "sql", "query", "tabela", "backup", "restaur"],
    sub: [["Backup e restauração", ["backup", "restaur"]], ["Desempenho", ["lento", "lentidao"]]] },
  integracao: { termos: ["integracao", "integrar", "api", "webhook", "sincroniz", "remessa", "retorno", "nota fiscal"],
    sub: [["API", ["api", "webhook"]], ["Arquivos e remessas", ["remessa", "retorno", "arquivo"]]] },
  servidores: { termos: ["servidor", "hospedagem", "dominio", "certificado", "ssl", "dns", "e-mail", "email", "caixa postal"],
    sub: [["Domínio e certificado", ["dominio", "certificado", "ssl", "dns"]], ["E-mail", ["email", "e-mail", "caixa postal"]]] },
  seguranca: { termos: ["invadid", "virus", "vazamento", "phishing", "lgpd", "ataque", "suspeit", "vulnerab", "ransomware"],
    sub: [["Vulnerabilidade", ["vulnerab"]], ["LGPD", ["lgpd", "dados pessoais"]]] },
};

export function classificar(assunto: string, descricao: string, categorias: Categoria[]) {
  const texto = normalizar(assunto + " " + descricao);
  const pontos = categorias.map(c => ({ c, n: tem(texto, regrasCategorias[c.id]?.termos ?? [normalizar(c.nome)]) + (texto.includes(normalizar(c.nome)) ? 1 : 0) }))
    .sort((a, b) => b.n - a.n);
  const melhor = pontos[0] && pontos[0].n > 0 ? pontos[0] : pontos.find(p => p.c.id === "sistema") ?? pontos[0];
  const categoria = melhor?.c;
  const regras = categoria ? regrasCategorias[categoria.id]?.sub ?? [] : [];
  const sub = regras.find(([nome, termos]) => categoria!.subcategorias.includes(nome) && tem(texto, termos) > 0)?.[0]
    ?? categoria?.subcategorias.find(s => texto.includes(normalizar(s))) ?? categoria?.subcategorias[0] ?? "";
  let tipo: TipoChamado = "Incidente";
  if (/\bbug\b|desalinhad|sobrepost|por cima|botao .* errad/.test(texto)) tipo = "Bug";
  else if (categoria?.id === "orientacao" || /\b(duvida|como faco|como exporto|como)\b/.test(texto) && !/\berro\b/.test(texto)) tipo = "Dúvida";
  else if (/\b(solicito|preciso de|gostaria|criar|liberar|cadastrar|instalar|novo usuario)\b/.test(texto)) tipo = "Requisição";
  const total = pontos.reduce((s, p) => s + p.n, 0);
  const certeza = melhor && melhor.n > 0 ? Math.min(0.95, 0.45 + (melhor.n / Math.max(total, 1)) * 0.3 + melhor.n * 0.05) : 0.3;
  return { tipo, categoria: categoria?.id ?? "", subcategoria: sub, certeza: Math.round(certeza * 100) / 100 };
}

export function sugerirArtigos(assunto: string, descricao: string, artigos: Artigo[], maximo = 3) {
  const consulta = assunto + " " + descricao;
  return artigos.map(a => ({ a, s: semelhanca(consulta, a.titulo + " " + a.palavras + " " + a.palavras + " " + a.texto.slice(0, 500)) }))
    .filter(x => x.s >= 0.2).sort((x, y) => y.s - x.s).slice(0, maximo).map(x => x.a);
}

export function parecidos(assunto: string, descricao: string, chamados: Chamado[], maximo = 3) {
  const consulta = assunto + " " + descricao;
  return chamados.map(c => ({ c, s: semelhanca(consulta, c.assunto + " " + c.assunto + " " + c.descricao.slice(0, 500)) }))
    .filter(x => x.s >= 0.3).sort((x, y) => y.s - x.s).slice(0, maximo).map(x => x.c);
}

const fuso = -3 * 60;
const minutosDoDia = (hora: string) => { const [h = 0, m = 0] = hora.split(":").map(Number); return h * 60 + m; };

export function minutosEntre(inicio: number, fim: number, horario: Horario | null) {
  if (fim <= inicio) return 0;
  if (!horario) return Math.floor((fim - inicio) / 60_000);
  const abre = minutosDoDia(horario.inicio), fecha = minutosDoDia(horario.fim);
  if (fecha <= abre || !horario.dias.length) return 0;
  const feriados = new Set(horario.feriados);
  const local = (ms: number) => new Date(ms + fuso * 60_000);
  let dia = local(inicio);
  dia = new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate()));
  let total = 0;
  for (let i = 0; i < 3700; i++) {
    const baseUtc = dia.getTime() - fuso * 60_000;
    if (baseUtc > fim) break;
    const data = dia.toISOString().slice(0, 10);
    if (horario.dias.includes(dia.getUTCDay()) && !feriados.has(data)) {
      const a = Math.max(inicio, baseUtc + abre * 60_000), b = Math.min(fim, baseUtc + fecha * 60_000);
      if (b > a) total += (b - a) / 60_000;
    }
    dia = new Date(dia.getTime() + 86_400_000);
  }
  return Math.floor(total);
}

export function politicaDe(c: Pick<Chamado, "cliente" | "projeto" | "prioridade">, politicas: Politica[]) {
  const candidatas = politicas.filter(p => p.prioridade === c.prioridade && (!p.cliente || p.cliente === c.cliente) && (!p.projeto || p.projeto === c.projeto));
  return candidatas.sort((a, b) => (Number(Boolean(b.cliente)) * 2 + Number(Boolean(b.projeto))) - (Number(Boolean(a.cliente)) * 2 + Number(Boolean(a.projeto))))[0];
}

const situacao = (usado: number, limite: number, fechado: boolean): SituacaoPrazo =>
  fechado ? (usado <= limite ? "cumprido" : "estourado") : usado > limite ? "estourado" : usado >= limite * 0.8 ? "atencao" : "no-prazo";

export function calcularSla(c: Chamado, politicas: Politica[], horario: Horario, agora = Date.now()): Sla {
  const p = politicaDe(c, politicas);
  if (!p) return { politica: null, util: false, primeiro: null, resolucao: null };
  const h = p.util ? horario : null;
  const inicio = Date.parse(c.abertoEm);
  const fimPrimeiro = c.primeiroEm ? Date.parse(c.primeiroEm) : agora;
  const fimResolucao = c.resolvidoEm && concluido(c.estado) ? Date.parse(c.resolvidoEm) : agora;
  const usadoPrimeiro = minutosEntre(inicio, fimPrimeiro, h);
  const usadoResolucao = minutosEntre(inicio, fimResolucao, h);
  return {
    politica: p.id, util: p.util,
    primeiro: { limite: p.primeiro, usado: usadoPrimeiro, situacao: situacao(usadoPrimeiro, p.primeiro, Boolean(c.primeiroEm)) },
    resolucao: p.resolucao === null ? null : { limite: p.resolucao, usado: usadoResolucao, situacao: situacao(usadoResolucao, p.resolucao, Boolean(c.resolvidoEm && concluido(c.estado))) },
  };
}

export const duracao = (minutos: number) => {
  if (minutos < 60) return minutos + " min";
  const h = Math.floor(minutos / 60), m = minutos % 60;
  if (h < 24) return h + " h" + (m ? " " + m + " min" : "");
  const d = Math.floor(h / 24), r = h % 24;
  return d + (d === 1 ? " dia" : " dias") + (r ? " " + r + " h" : "");
};

export function siglaDe(nome: string, usadas: Set<string>) {
  const limpo = normalizar(nome).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").trim();
  const partes = limpo.split(/\s+/).filter(p => p.length > 2 || /\d/.test(p));
  const opcoes = [
    partes.length > 1 ? partes.map(p => p[0]).join("").slice(0, 4) : "",
    (partes[0] ?? limpo).replace(/\s/g, "").slice(0, 4),
    (partes[0] ?? limpo).replace(/\s/g, "").slice(0, 3) + (partes[1]?.[0] ?? ""),
  ].filter(s => s.length >= 2);
  for (const s of opcoes) if (!usadas.has(s)) return s;
  const base = opcoes[0] ?? "CLI";
  for (let i = 2; i < 100; i++) if (!usadas.has(base.slice(0, 4) + i)) return base.slice(0, 4) + i;
  return base + Date.now().toString(36).slice(-3).toUpperCase();
}
