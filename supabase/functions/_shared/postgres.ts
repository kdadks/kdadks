import postgres from "npm:postgres@3.4.7";

const DB_TIMEOUT_MS = 5000;

type PostgresResult = Array<Record<string, unknown>> & {
  count?: number;
};

type PostgresReservedConnection = {
  unsafe(query: string, parameters?: unknown[]): Promise<PostgresResult>;
  release(): void;
};

type PostgresSql = {
  unsafe(query: string, parameters?: unknown[]): Promise<PostgresResult>;
  reserve(): Promise<PostgresReservedConnection>;
};

type QueryResult = {
  rows: Record<string, unknown>[];
  rowCount: number;
};

type Connection = {
  query(text: string, values?: unknown[]): Promise<QueryResult>;
  release(): void;
};

function describeTarget(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    return `${parsed.hostname}:${parsed.port || "5432"}`;
  } catch {
    return "invalid-url";
  }
}

function withTimeout<T>(promise: Promise<T>, label: string, target: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`eSign DB ${label} timed out after ${DB_TIMEOUT_MS}ms (${target})`));
      }, DB_TIMEOUT_MS);
    })
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export class EsignPostgresPool {
  private readonly sql: PostgresSql;
  private readonly target: string;

  constructor(connectionString: string) {
    this.target = describeTarget(connectionString);
    this.sql = postgres(connectionString, {
      prepare: false,
      max: 3,
      connect_timeout: 5,
      idle_timeout: 20,
      transform: { undefined: null }
    });
  }

  async connect(): Promise<Connection> {
    const reservePromise: Promise<PostgresReservedConnection> = this.sql.reserve();
    const reserved = await withTimeout(reservePromise, "connect", this.target).catch((error) => {
      void reservePromise.then((conn) => conn.release()).catch(() => {});
      throw error;
    });
    return {
      query: async (text, values = []) => {
        const result = await withTimeout(
          reserved.unsafe(text, values as never[]),
          "query",
          this.target
        );
        return {
          rows: Array.from(result),
          rowCount: result.count ?? result.length
        };
      },
      release: () => reserved.release()
    };
  }

  async query(text: string, values: unknown[] = []): Promise<QueryResult> {
    const result = await withTimeout(
      this.sql.unsafe(text, values as never[]),
      "query",
      this.target
    );
    return {
      rows: Array.from(result),
      rowCount: result.count ?? result.length
    };
  }
}
