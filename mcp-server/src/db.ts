import pg from "pg";

// Tipos de data viram texto: o servidor formata tudo em ISO via SQL.
export function createPool(url: string) {
  return new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
}

/**
 * Toda consulta roda numa transação READ ONLY que termina em ROLLBACK:
 * mesmo que alguém escreva um INSERT por engano, o Postgres recusa.
 */
export async function readOnly<T>(
  pool: pg.Pool,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    return await fn(client);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
