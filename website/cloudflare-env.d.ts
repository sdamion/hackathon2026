declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    ADMIN_EMAIL?: string;
    SITE_ORIGIN?: string;
    MOLLIE_API_KEY?: string;
    AUDIT_WORKER_TOKEN?: string;
    BLOCKFROST_PROJECT_ID?: string;
    CARDANO_OPERATOR_ADDRESS?: string;
    CARDANO_RECEIPT_POLICY_ID?: string;
    CARDANO_RECEIPT_ADDRESS?: string;
    CARDANO_NETWORK?: "preview" | "preprod" | "mainnet";
  }
}
