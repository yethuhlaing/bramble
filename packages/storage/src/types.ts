import type {
    BucketName,
    ObjectLocation,
    StorageKey,
    StoragePrefix,
} from "./keys";

export type PutOptions = {
    contentType: string;
    /**
     * Overrides the bucket default. Public objects are immutable and
     * content-addressed, so the default there is a one-year immutable lifetime.
     */
    cacheControl?: string;
};

export type PutResult = {
    bucket: BucketName;
    key: StorageKey;
    /** Present only for the public bucket. */
    publicUrl: string | null;
    /** True when an object already existed at this key, so nothing was written. */
    deduplicated: boolean;
};

export type StoredObject = {
    body: Uint8Array;
    contentType: string | null;
    size: number;
};

/**
 * The dependency contract. Both the R2-backed implementation and the
 * in-memory fake satisfy it.
 */
export interface Storage {
    /**
     * Writes `body` under a content-addressed key derived from its bytes.
     *
     * The caller supplies the object's location, never its filename: the hash
     * is computed here, so a caller cannot write mismatched content under an
     * existing key. Identical bytes produce an identical key and the write is
     * skipped; different bytes produce a different key. Nothing is overwritten.
     */
    put(
        bucket: BucketName,
        location: ObjectLocation,
        extension: string,
        body: Uint8Array,
        options: PutOptions,
    ): Promise<PutResult>;

    get(bucket: BucketName, key: StorageKey): Promise<StoredObject | null>;

    exists(bucket: BucketName, key: StorageKey): Promise<boolean>;

    /** Short-lived signed URL. The only way to reach the private bucket. */
    signedUrl(
        bucket: BucketName,
        key: StorageKey,
        expiresInSeconds: number,
    ): Promise<string>;

    /**
     * Stable CDN URL for a public-bucket object. Throws for the private
     * bucket, which has no public URL by design.
     */
    publicUrl(key: StorageKey): string;

    /** Deletes every object under a prefix. Returns the number removed. */
    deleteByPrefix(bucket: BucketName, prefix: StoragePrefix): Promise<number>;

    /** Reachability probe for the health endpoint. */
    ping(): Promise<boolean>;
}
