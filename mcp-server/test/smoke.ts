// Teste rápido: sobe o servidor por stdio, chama cada ferramenta e confere que
// nada de custo/cliente/nota aparece. Precisa de DATABASE_URL, FLOWHUB_USER_EMAIL
// e FLOWHUB_PUBLIC_URL no ambiente (use o usuário read-only).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import pg from "pg";

let failed = 0;
const check = (name: string, pass: boolean, extra = "") => {
  console.log(`${pass ? "OK  " : "FALHOU"} ${name}${extra ? " — " + extra : ""}`);
  if (!pass) failed++;
};

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [new URL("../src/index.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")],
  env: { ...(process.env as Record<string, string>) },
  stderr: "inherit",
});
const client = new Client({ name: "smoke", version: "0" });
await client.connect(transport);

const call = async (name: string, args: Record<string, unknown>) => {
  const res: any = await client.callTool({ name, arguments: args });
  const text = res.content[0].text as string;
  return { isError: !!res.isError, text, data: res.isError ? null : JSON.parse(text) };
};

// 1) Só as 4 ferramentas, todas marcadas como somente leitura.
const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check("expõe só as 5 ferramentas", names.join() === "buscar_impressoes,detalhes_impressao,listar_impressoes_recentes,resumo_periodo,ver_foto", names.join(", "));
check("todas com readOnlyHint", tools.every((t) => t.annotations?.readOnlyHint === true));

// 2) Cada ferramenta.
const all = JSON.stringify;
const outputs: string[] = [];

const rec = await call("listar_impressoes_recentes", { dias: 365 });
outputs.push(rec.text);
check("listar_impressoes_recentes", !rec.isError && Array.isArray(rec.data), `${rec.data?.length} registros`);
const first = rec.data?.[0];
console.log("   exemplo:", all(first));
check("datas em ISO", rec.data.every((r: any) => /^\d{4}-\d{2}-\d{2}$/.test(r.data)));

if (first) {
  const found = await call("buscar_impressoes", { texto: first.peca.slice(0, 4).toUpperCase() });
  outputs.push(found.text);
  check("buscar_impressoes (sem diferenciar maiúsculas)", !found.isError && found.data.some((p: any) => p.id === first.id), `${found.data?.length} peças`);
  const byCat = await call("buscar_impressoes", { texto: first.peca.slice(0, 4), categoria: first.categoria.slice(0, 3) });
  outputs.push(byCat.text);
  check("buscar_impressoes com categoria", !byCat.isError, `${byCat.data?.length} peças`);

  const det = await call("detalhes_impressao", { id: first.id });
  outputs.push(det.text);
  check("detalhes_impressao", !det.isError && det.data.id === first.id, `${det.data?.impressoes?.length} impressões`);
  const missing = await call("detalhes_impressao", { id: "nao-existe" });
  check("detalhes_impressao id inexistente → erro", missing.isError);
}

const hoje = new Date().toISOString().slice(0, 10);
const ano = `${new Date().getFullYear() - 1}${hoje.slice(4)}`;
const sum = await call("resumo_periodo", { inicio: ano, fim: hoje });
outputs.push(sum.text);
check("resumo_periodo", !sum.isError && Array.isArray(sum.data.por_categoria), `${sum.data?.impressoes} impressões, ${sum.data?.por_categoria?.length} categorias`);
console.log("   top:", all(sum.data?.pecas_mais_impressas?.slice(0, 3)));
const bad = await call("resumo_periodo", { inicio: "ontem", fim: hoje });
check("resumo_periodo data inválida → erro", bad.isError);

// ver_foto: acha uma foto real pelas peças mais impressas.
let fotoUrl: string | undefined;
for (const p of sum.data?.pecas_mais_impressas ?? []) {
  const d = await call("detalhes_impressao", { id: p.id });
  fotoUrl = d.data?.impressoes?.flatMap((i: any) => i.fotos)[0];
  if (fotoUrl) break;
}
if (fotoUrl) {
  const res: any = await client.callTool({ name: "ver_foto", arguments: { foto: fotoUrl } });
  const img = res.content[0];
  const bytes = img.type === "image" ? Buffer.from(img.data, "base64") : Buffer.alloc(0);
  const magic = bytes.subarray(0, 4).toString("hex");
  check("ver_foto devolve imagem", !res.isError && img.type === "image" && /^(ffd8ff|89504e47|52494646|47494638)/.test(magic), res.isError ? img.text : `${img.mimeType}, ${Math.round(bytes.length / 1024)} KB`);
} else {
  console.log("AVISO nenhuma foto achada nas peças do topo; ver_foto não testada");
}
const outro: any = await client.callTool({ name: "ver_foto", arguments: { foto: "https://example.com/x.jpg" } });
check("ver_foto recusa endereço de fora", outro.isError === true);
const naoExiste: any = await client.callTool({ name: "ver_foto", arguments: { foto: "00000000-0000-4000-8000-000000000000.jpg" } });
check("ver_foto recusa foto que não é do banco", naoExiste.isError === true);

// 3) Nada sensível nas respostas.
// Confere só as CHAVES do JSON (valores como nome de peça podem ter qualquer texto).
const forbidden = /pricePerGram|unitCost|preco|preço|custo|cost|margem|margin|customer|cliente|requester|email|note|failureReason|password/i;
const keysOf = (v: unknown): string[] => Array.isArray(v) ? v.flatMap(keysOf) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : [];
const leak = outputs.map((o) => keysOf(JSON.parse(o)).find((k) => forbidden.test(k))).find(Boolean);
check("nenhuma chave de custo/cliente/nota nas respostas", !leak, leak ?? "");

await client.close();

// 4) O usuário do banco realmente não consegue ler custo nem escrever.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL!.replace(/[?&]schema=[^&]*/, "") });
const denied = async (sql: string) => pool.query(sql).then(() => false, () => true);
const readCost = await denied(`SELECT "pricePerGram" FROM "PrintRecordFilament" LIMIT 1`);
const readNote = await denied(`SELECT note FROM "PrintRecord" LIMIT 1`);
const readQueue = await denied(`SELECT customer FROM "PrintQueueEntry" LIMIT 1`);
const write = await denied(`UPDATE "PrintItem" SET name = name WHERE false`);
await pool.end();
check("banco recusa ler custo (pricePerGram)", readCost);
check("banco recusa ler notas", readNote);
check("banco recusa ler clientes da fila", readQueue);
check("banco recusa escrita", write);
if (!(readCost && readNote && readQueue && write)) console.log("   → DATABASE_URL não é o usuário read-only (veja grant-readonly.sql).");

console.log(failed ? `\n${failed} falha(s)` : "\nTudo certo.");
process.exit(failed ? 1 : 0);
