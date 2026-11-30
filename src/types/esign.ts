export interface EsignSignerInput {
  name: string;
  email: string;
  role: string;
  signing_order: number;
}

export interface EsignSignerStatus {
  id: string;
  name: string;
  email: string;
  role: string;
  signing_order: number;
  signing_status: string;
  signing_url?: string;
}

export interface EsignDocumentStatus {
  id: string;
  title: string;
  status: string;
  completed_at: string | null;
  signing_request: {
    id: string;
    status: string;
    provider: string | null;
    signing_order: 'SEQUENTIAL' | 'PARALLEL';
    created_at: string;
  } | null;
  signers: EsignSignerStatus[];
}
