import { Pool } from "https://deno.land/x/postgres@v0.19.3/mod.ts";

type QueryResult = {
  rows: Record<string, unknown>[];
  rowCount: number;
};

type Connection = {
  query(text: string, values?: unknown[]): Promise<QueryResult>;
  release(): void;
};

export class EsignPostgresPool {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool(connectionString, 1, true);
  }

  async connect(): Promise<Connection> {
    const client = await this.pool.connect();
    return {
      query: async (text, values = []) => {
        const result = await client.queryObject<Record<string, unknown>>(text, values);
        return {
          rows: result.rows,
          rowCount: result.rowCount ?? result.rows.length
        };
      },
      release: () => client.release()
    };
  }

  async query(text: string, values: unknown[] = []): Promise<QueryResult> {
    const client = await this.connect();
    try {
      return await client.query(text, values);
    } finally {
      client.release();
    }
  }
}
