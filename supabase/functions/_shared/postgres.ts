import postgres from "npm:postgres@3.4.7";

type QueryResult = {
  rows: Record<string, unknown>[];
  rowCount: number;
};

type Connection = {
  query(text: string, values?: unknown[]): Promise<QueryResult>;
  release(): void;
};

export class EsignPostgresPool {
  private readonly sql: ReturnType<typeof postgres>;

  constructor(connectionString: string) {
    this.sql = postgres(connectionString, {
      prepare: false,
      max: 3,
      connect_timeout: 5,
      idle_timeout: 20,
      transform: { undefined: null }
    });
  }

  async connect(): Promise<Connection> {
    const reserved = await this.sql.reserve();
    return {
      query: async (text, values = []) => {
        const result = await reserved.unsafe(text, values as never[]);
        return {
          rows: Array.from(result) as Record<string, unknown>[],
          rowCount: result.count ?? result.length
        };
      },
      release: () => reserved.release()
    };
  }

  async query(text: string, values: unknown[] = []): Promise<QueryResult> {
    const result = await this.sql.unsafe(text, values as never[]);
    return {
      rows: Array.from(result) as Record<string, unknown>[],
      rowCount: result.count ?? result.length
    };
  }
}
