/**
 * Explicit, typed configuration for the storage package.
 *
 * This package never reads `process.env` and never imports the application's
 * generated `ENV`.
 */
export type StorageConfig = {
    R2_ACCOUNT_ID: string;
    R2_ACCESS_KEY_ID: string;
    R2_SECRET_ACCESS_KEY: string;
    /** CDN-fronted bucket: immutable, content-addressed, long cache lifetime. */
    R2_PUBLIC_BUCKET: string;
    /** Reachable only by short-lived signed URL. */
    R2_PRIVATE_BUCKET: string;
    /** CDN hostname in front of the public bucket, no trailing slash. */
    R2_PUBLIC_BASE_URL: string;
};
