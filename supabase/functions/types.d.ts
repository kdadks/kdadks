declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

declare module "npm:@supabase/supabase-js@2" {
  export interface StorageBucket {
    public: boolean;
  }

  export interface StorageBucketApi {
    createSignedUploadUrl(
      path: string,
      options?: { upsert?: boolean }
    ): Promise<{ data: { signedUrl: string; token: string; path: string } | null; error: { message: string } | null }>;
    upload(
      path: string,
      body: unknown,
      options?: { contentType?: string; upsert?: boolean }
    ): Promise<{ data: { path: string } | null; error: { message: string } | null }>;
    download(
      path: string
    ): Promise<{ data: Blob | null; error: { message: string } | null }>;
    createSignedUrl(
      path: string,
      expiresIn: number,
      options?: { download?: string | boolean }
    ): Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
    remove(
      paths: string[]
    ): Promise<{ data: unknown; error: { message: string } | null }>;
  }

  export interface StorageClient {
    storage: {
      getBucket(id: string): Promise<{
        data: StorageBucket | null;
        error: { message: string; statusCode?: string | number } | null;
      }>;
      createBucket(
        id: string,
        options: {
          public: boolean;
          fileSizeLimit?: number;
          allowedMimeTypes?: string[];
        }
      ): Promise<{
        data: StorageBucket | null;
        error: { message: string } | null;
      }>;
      from(id: string): StorageBucketApi;
    };
  }

  export function createClient(
    supabaseUrl: string,
    supabaseKey: string,
    options?: Record<string, unknown>
  ): StorageClient;
}

declare module "npm:postgres@3.4.7" {
  type PostgresResult = Array<Record<string, unknown>> & {
    count?: number;
  };

  interface PostgresReservedConnection {
    unsafe(query: string, parameters?: unknown[]): Promise<PostgresResult>;
    release(): void;
  }

  interface PostgresSql {
    unsafe(query: string, parameters?: unknown[]): Promise<PostgresResult>;
    reserve(): Promise<PostgresReservedConnection>;
  }

  interface PostgresOptions {
    prepare?: boolean;
    max?: number;
    connect_timeout?: number;
    idle_timeout?: number;
    transform?: {
      undefined?: null;
    };
  }

  export default function postgres(
    connectionString: string,
    options?: PostgresOptions
  ): PostgresSql;
}
