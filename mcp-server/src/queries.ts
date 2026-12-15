import type pg from "pg";
import { readOnly } from "./db.ts";

// Só colunas listadas, nunca SELECT *. Só registros com sucesso e só do
// usuário configurado. Nada de custo, nota, falha, cliente ou fila.

export type Ctx = { pool: pg.Pool; userEmail: string; publicUrl: string };

const ok = "r.outcome = 'SUCCESS'";
const DAY = `to_char(r."printedAt", 'YYYY-MM-DD')`;

const photoUrl = (ctx: Ctx, filename: string) =>
  `${ctx.publicUrl}/uploads/prints/${filename}`;

// Sem acento e minúsculo, igual no SQL (translate) e no JS.
const FROM = "áàâãäéèêëíìîïóòôõöúùûüç";
const TO = "aaaaaeeeeiiiiooooouuuuc";
export const fold = (s: string) =>
  s.toLowerCase().replace(/./g, (c) => {
    const i = FROM.indexOf(c);
    return i >= 0 ? TO[i]! : c;
  });
const sqlFold = (expr: string) => `translate(lower(${expr}), '${FROM}', '${TO}')`;

const FILAMENTS = `(SELECT coalesce(json_agg(json_build_object(
    'tipo', f.type, 'cor', f."colorName", 'marca', f."brandName", 'hex', f.colors,
    'gramas', f.grams) ORDER BY f.position), '[]'::json)
  FROM "PrintRecordFilament" f WHERE f."recordId" = r.id)`;
const PHOTOS = `(SELECT coalesce(json_agg(p.filename ORDER BY p."createdAt"), '[]'::json)
  FROM "PrintPhoto" p WHERE p."recordId" = r.id)`;

async function userId(client: pg.PoolClient, ctx: Ctx) {
  const { rows } = await client.query(`SELECT id FROM "User" WHERE email = $1`, [ctx.userEmail]);
  if (!rows[0]) throw new Error("Usuário FLOWHUB_USER_EMAIL não encontrado no banco.");
  return rows[0].id as string;
}

export function listarImpressoesRecentes(ctx: Ctx, dias: number) {
  return readOnly(ctx.pool, async (c) => {
    const uid = await userId(c, ctx);
    const { rows } = await c.query(
      `SELECT r.id, i.id AS "pecaId", i.name AS peca, ${DAY} AS data, cat.name AS categoria,
              r.units AS unidades, ${FILAMENTS} AS filamentos, ${PHOTOS} AS fotos
         FROM "PrintRecord" r
         JOIN "PrintItem" i ON i.id = r."itemId"
         LEFT JOIN "Category" cat ON cat.id = i."categoryId"
        WHERE i."userId" = $1 AND ${ok}
          AND r."printedAt" >= now() - make_interval(days => $2::int)
        ORDER BY r."printedAt" DESC, r."createdAt" DESC
        LIMIT 100`,
      [uid, dias],
    );
    return rows.map((r) => ({
      id: r.pecaId, registro: r.id, peca: r.peca, data: r.data,
      categoria: r.categoria ?? "Sem categoria", status: "sucesso", unidades: r.unidades,
      filamentos: r.filamentos.map(({ gramas: _g, ...f }: any) => f),
      fotos: r.fotos.map((f: string) => photoUrl(ctx, f)),
    }));
  });
}

export function buscarImpressoes(ctx: Ctx, texto: string, categoria?: string) {
  const like = (s: string) => `%${fold(s).replace(/[\\%_]/g, "\\$&")}%`;
  return readOnly(ctx.pool, async (c) => {
    const uid = await userId(c, ctx);
    const { rows } = await c.query(
      `SELECT i.id, i.name AS peca, cat.name AS categoria, s.ultima, s.unidades, s.registros,
              (SELECT p.filename FROM "PrintPhoto" p JOIN "PrintRecord" r ON r.id = p."recordId"
                WHERE r."itemId" = i.id AND ${ok}
                ORDER BY r."printedAt" DESC, p."createdAt" LIMIT 1) AS foto
         FROM "PrintItem" i
         LEFT JOIN "Category" cat ON cat.id = i."categoryId"
         JOIN LATERAL (
           SELECT to_char(max(r."printedAt"), 'YYYY-MM-DD') AS ultima,
                  sum(r.units)::int AS unidades, count(*)::int AS registros
             FROM "PrintRecord" r WHERE r."itemId" = i.id AND ${ok}) s ON s.registros > 0
        WHERE i."userId" = $1
          AND (${sqlFold("i.name")} LIKE $2 OR ${sqlFold("coalesce(cat.name, '')")} LIKE $2)
          AND ($3::text IS NULL OR ${sqlFold("coalesce(cat.name, '')")} LIKE $3)
        ORDER BY s.ultima DESC, i.name
        LIMIT 30`,
      [uid, like(texto), categoria ? like(categoria) : null],
    );
    return rows.map((r) => ({
      id: r.id, peca: r.peca, categoria: r.categoria ?? "Sem categoria",
      ultima_impressao: r.ultima, unidades_impressas: r.unidades, impressoes: r.registros,
      foto: r.foto ? photoUrl(ctx, r.foto) : null,
    }));
  });
}

export function detalhesImpressao(ctx: Ctx, id: string) {
  return readOnly(ctx.pool, async (c) => {
    const uid = await userId(c, ctx);
    const item = (
      await c.query(
        `SELECT i.id, i.name AS peca, i."modelUrl" AS modelo_url, cat.name AS categoria,
                d.name AS derivada_de
           FROM "PrintItem" i
           LEFT JOIN "Category" cat ON cat.id = i."categoryId"
           LEFT JOIN "PrintItem" d ON d.id = i."derivedFromId"
          WHERE i.id = $1 AND i."userId" = $2`,
        [id, uid],
      )
    ).rows[0];
    if (!item) return null;
    const { rows } = await c.query(
      `SELECT r.id, ${DAY} AS data, r.units AS unidades, r."totalMinutes" AS minutos,
              r."printerName" AS impressora, r.slicer AS fatiador,
              r."layerHeightMm" AS altura_camada_mm, r."infillPercent" AS infill_percent,
              r."infillPattern" AS infill_padrao, r.walls AS paredes,
              r."temperatureC" AS temperatura_c, r.extras, r."isDefault" AS padrao,
              ${FILAMENTS} AS filamentos, ${PHOTOS} AS fotos,
              (SELECT coalesce(json_agg(json_build_object('nome', e.name, 'quantidade', e.quantity)
                        ORDER BY e.position), '[]'::json)
                 FROM "PrintRecordExtraItem" e WHERE e."recordId" = r.id) AS itens_extras
         FROM "PrintRecord" r
        WHERE r."itemId" = $1 AND ${ok}
        ORDER BY r."printedAt" DESC, r."createdAt" DESC`,
      [id],
    );
    return {
      ...item,
      categoria: item.categoria ?? "Sem categoria",
      impressoes: rows.map((r) => ({
        ...r,
        fotos: r.fotos.map((f: string) => photoUrl(ctx, f)),
      })),
    };
  });
}

export function resumoPeriodo(ctx: Ctx, inicio: string, fim: string) {
  const range = `i."userId" = $1 AND ${ok}
     AND r."printedAt" >= $2::date AND r."printedAt" < $3::date + 1`;
  const base = `FROM "PrintRecord" r JOIN "PrintItem" i ON i.id = r."itemId"
     LEFT JOIN "Category" cat ON cat.id = i."categoryId"`;
  return readOnly(ctx.pool, async (c) => {
    const uid = await userId(c, ctx);
    const args = [uid, inicio, fim];
    const tot = await c.query(`SELECT count(*)::int AS impressoes, coalesce(sum(r.units), 0)::int AS unidades ${base} WHERE ${range}`, args);
    const cats = await c.query(
        `SELECT coalesce(cat.name, 'Sem categoria') AS categoria, count(*)::int AS impressoes,
                sum(r.units)::int AS unidades ${base} WHERE ${range}
          GROUP BY 1 ORDER BY unidades DESC, categoria`, args);
    const top = await c.query(
        `SELECT i.id, i.name AS peca, coalesce(cat.name, 'Sem categoria') AS categoria,
                count(*)::int AS impressoes, sum(r.units)::int AS unidades ${base} WHERE ${range}
          GROUP BY i.id, i.name, cat.name ORDER BY unidades DESC, impressoes DESC, i.name LIMIT 10`, args);
    return { inicio, fim, ...tot.rows[0], por_categoria: cats.rows, pecas_mais_impressas: top.rows };
  });
}
