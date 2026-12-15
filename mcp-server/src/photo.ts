import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { readOnly } from "./db.ts";
import type { Ctx } from "./queries.ts";

const MAX_BYTES = 5 * 1024 * 1024;
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif)$/i;
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

// O Caddy assina o HTTPS com uma CA interna. Duas formas de confiar nela:
// FLOWHUB_CA_CERT (caminho do root.crt, o certo) ou FLOWHUB_TLS_INSECURE=1
// (aceita qualquer certificado, só para o endereço do FlowHub).
function tlsOptions() {
  const caPath = process.env.FLOWHUB_CA_CERT?.trim();
  if (caPath) return { ca: readFileSync(caPath) };
  if (process.env.FLOWHUB_TLS_INSECURE === "1") return { rejectUnauthorized: false };
  return {};
}

function download(url: URL): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.get(url, { ...(url.protocol === "https:" ? tlsOptions() : {}), timeout: 15_000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) { req.destroy(new Error("TOO_BIG")); return; }
        chunks.push(c);
      });
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/**
 * Aceita a URL (ou o nome do arquivo) devolvida pelas outras ferramentas. Só
 * baixa se o arquivo for foto de uma impressão com sucesso do usuário: nunca
 * busca um endereço qualquer.
 */
export type FotoResult = { data: string; mimeType: string } | { error: string };

export async function verFoto(ctx: Ctx, foto: string): Promise<FotoResult> {
  const filename = foto.trim().split(/[/?#]/).filter(Boolean).pop() ?? "";
  if (!NAME.test(filename)) return { error: "Foto inválida: use uma URL devolvida pelas outras ferramentas." };

  const known = await readOnly(ctx.pool, async (c) => {
    const { rows } = await c.query(
      `SELECT 1 FROM "PrintPhoto" p
         JOIN "PrintRecord" r ON r.id = p."recordId"
         JOIN "PrintItem" i ON i.id = r."itemId"
         JOIN "User" u ON u.id = i."userId"
        WHERE p.filename = $1 AND r.outcome = 'SUCCESS' AND u.email = $2`,
      [filename, ctx.userEmail],
    );
    return rows.length > 0;
  });
  if (!known) return { error: "Foto não encontrada." };

  try {
    const data = await download(new URL(`${ctx.publicUrl}/uploads/prints/${filename}`));
    const ext = filename.split(".").pop()!.toLowerCase();
    return { data: data.toString("base64"), mimeType: MIME[ext]! };
  } catch (e) {
    const msg = (e as Error).message;
    console.error("ver_foto:", msg);
    if (msg === "TOO_BIG") return { error: "Foto maior que 5 MB; abra o link no navegador." };
    if (/certificate|self.signed|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(msg))
      return { error: "Certificado do servidor não é confiável: defina FLOWHUB_CA_CERT ou FLOWHUB_TLS_INSECURE=1 (veja o README)." };
    return { error: "Não consegui baixar a foto do servidor do FlowHub." };
  }
}
