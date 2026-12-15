import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createPool } from "./db.ts";
import * as q from "./queries.ts";
import { verFoto } from "./photo.ts";

// Atenção: stdout é o canal do protocolo MCP. Logs só em stderr.
function env(name: string) {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Variável ${name} não definida (veja o README).`);
    process.exit(1);
  }
  return v;
}

const ctx: q.Ctx = {
  pool: createPool(env("DATABASE_URL").replace(/[?&]schema=[^&]*/, "")),
  userEmail: env("FLOWHUB_USER_EMAIL"),
  publicUrl: env("FLOWHUB_PUBLIC_URL").replace(/\/+$/, ""),
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD").refine(
  (s) => !Number.isNaN(Date.parse(s)), "Data inválida",
);
const readOnlyHint = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const server = new McpServer({ name: "flowhub-impressoes", version: "0.1.0" });

// Respostas em JSON compacto, sem indentação.
async function run(fn: () => Promise<unknown>) {
  try {
    const data = await fn();
    if (data === null) return { isError: true, content: [{ type: "text" as const, text: "Não encontrado." }] };
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  } catch (e) {
    console.error(e);
    return { isError: true, content: [{ type: "text" as const, text: "Erro ao consultar o FlowHub." }] };
  }
}

server.registerTool("listar_impressoes_recentes", {
  description: "Impressões concluídas com sucesso nos últimos N dias: peça, data (ISO), categoria, filamentos (tipo, cor, marca, hex), status e fotos.",
  inputSchema: { dias: z.number().int().min(1).max(365).default(14).describe("Janela em dias (padrão 14)") },
  annotations: readOnlyHint,
}, ({ dias }) => run(() => q.listarImpressoesRecentes(ctx, dias)));

server.registerTool("buscar_impressoes", {
  description: "Busca peças pelo nome ou categoria (sem diferenciar maiúsculas e acentos). Devolve até 30 peças com a última impressão e uma foto.",
  inputSchema: { texto: z.string().trim().min(1).max(100), categoria: z.string().trim().max(100).optional() },
  annotations: readOnlyHint,
}, ({ texto, categoria }) => run(() => q.buscarImpressoes(ctx, texto, categoria)));

server.registerTool("detalhes_impressao", {
  description: "Detalhes de uma peça (id vindo das outras ferramentas): categoria, cada impressão com configuração do fatiador, filamentos, itens extras e fotos. Sem custos.",
  inputSchema: { id: z.string().trim().min(1).max(64) },
  annotations: readOnlyHint,
}, ({ id }) => run(() => q.detalhesImpressao(ctx, id)));

server.registerTool("resumo_periodo", {
  description: "Resumo entre duas datas ISO (fim inclusive): total, quantidade por categoria e as 10 peças mais impressas.",
  inputSchema: { inicio: isoDate, fim: isoDate },
  annotations: readOnlyHint,
}, ({ inicio, fim }) => run(() => (inicio > fim
  ? Promise.reject(new Error("inicio depois de fim"))
  : q.resumoPeriodo(ctx, inicio, fim))));

server.registerTool("ver_foto", {
  description: "Mostra a imagem de uma foto de impressão. Passe uma URL do campo fotos/foto devolvido pelas outras ferramentas (máx. 5 MB).",
  inputSchema: { foto: z.string().trim().min(1).max(300) },
  annotations: { ...readOnlyHint, openWorldHint: false },
}, async ({ foto }) => {
  try {
    const r = await verFoto(ctx, foto);
    if ("data" in r) return { content: [{ type: "image" as const, data: r.data, mimeType: r.mimeType }] };
    return { isError: true, content: [{ type: "text" as const, text: r.error }] };
  } catch (e) {
    console.error(e);
    return { isError: true, content: [{ type: "text" as const, text: "Erro ao buscar a foto." }] };
  }
});

await server.connect(new StdioServerTransport());
console.error("flowhub-impressoes (somente leitura) pronto.");
