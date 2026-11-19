import {
    contentHash,
    storageKey,
    type BucketName,
    type ObjectLocation,
    type StorageKey,
    type StoragePrefix,
} from "./keys";
import type { PutOptions, PutResult, Storage, StoredObject } from "./types";

export type FakeStorageOptions = {
    /** Stands in for the CDN hostname. */
    publicBaseUrl?: string;
};

export type FakeStorage = Storage & {
    /** Every key currently held in a bucket, sorted. */
    keys(bucket: BucketName): StorageKey[];
    /** Every signed URL issued, for assertions about expiry. */
    readonly signed: ReadonlyArray<{
        bucket: BucketName;
        key: StorageKey;
        expiresInSeconds: number;
    }>;
    reset(): void;
};

type Stored = { body: Uint8Array; contentType: string; cacheControl: string };

/**
 * In-memory `Storage`. Implements the same interface as the R2-backed
 * implementation, so fake and real are substitutable by construction.
 */
export function createFakeStorage(
    options: FakeStorageOptions = {},
): FakeStorage {
    const publicBase = (
        options.publicBaseUrl ?? "https://cdn.test.invalid"
    ).replace(/\/+$/, "");

    const buckets: Record<BucketName, Map<string, Stored>> = {
        public: new Map(),
        private: new Map(),
    };

    const signed: Array<{
        bucket: BucketName;
        key: StorageKey;
        expiresInSeconds: number;
    }> = [];

    function publicUrl(key: StorageKey): string {
        return `${publicBase}/${key}`;
    }

    return {
        get signed() {
            return signed;
        },

        keys(bucket: BucketName): StorageKey[] {
            return [...buckets[bucket].keys()].sort() as StorageKey[];
        },

        reset() {
            buckets.public.clear();
            buckets.private.clear();
            signed.length = 0;
        },

        async put(
            bucket: BucketName,
            location: ObjectLocation,
            extension: string,
            body: Uint8Array,
            putOptions: PutOptions,
        ): Promise<PutResult> {
            const key = storageKey(location, contentHash(body), extension);
            const url = bucket === "public" ? publicUrl(key) : null;

            if (buckets[bucket].has(key)) {
                return { bucket, key, publicUrl: url, deduplicated: true };
            }

            buckets[bucket].set(key, {
                body: new Uint8Array(body),
                contentType: putOptions.contentType,
                cacheControl:
                    putOptions.cacheControl ??
                    (bucket === "public"
                        ? "public, max-age=31536000, immutable"
                        : "private, no-store"),
            });

            return { bucket, key, publicUrl: url, deduplicated: false };
        },

        async get(
            bucket: BucketName,
            key: StorageKey,
        ): Promise<StoredObject | null> {
            const stored = buckets[bucket].get(key);
            if (!stored) return null;
            return {
                body: stored.body,
                contentType: stored.contentType,
                size: stored.body.byteLength,
            };
        },

        async exists(bucket: BucketName, key: StorageKey): Promise<boolean> {
            return buckets[bucket].has(key);
        },

        async signedUrl(
            bucket: BucketName,
            key: StorageKey,
            expiresInSeconds: number,
        ): Promise<string> {
            if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
                throw new Error(
                    `A signed URL needs a positive lifetime; received ${String(expiresInSeconds)}`,
                );
            }
            signed.push({ bucket, key, expiresInSeconds });
            return `https://signed.test.invalid/${bucket}/${key}?expires=${Math.ceil(expiresInSeconds)}`;
        },

        publicUrl,

        async deleteByPrefix(
            bucket: BucketName,
            prefix: StoragePrefix,
        ): Promise<number> {
            let removed = 0;
            for (const key of [...buckets[bucket].keys()]) {
                if (key.startsWith(prefix)) {
                    buckets[bucket].delete(key);
                    removed += 1;
                }
            }
            return removed;
        },

        async ping() {
            return true;
        },
    };
}
