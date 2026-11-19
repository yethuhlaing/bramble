import {
    DeleteObjectsCommand,
    GetObjectCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import type { StorageConfig } from "./config";
import {
    contentHash,
    storageKey,
    type BucketName,
    type ObjectLocation,
    type StorageKey,
    type StoragePrefix,
} from "./keys";
import type { PutOptions, PutResult, Storage, StoredObject } from "./types";

/** Objects are immutable by construction, so the CDN may hold them forever. */
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const PRIVATE_CACHE_CONTROL = "private, no-store";

/** S3 caps a single delete request at 1000 keys. */
const DELETE_BATCH_SIZE = 1000;

function isNotFound(error: unknown): boolean {
    const name = (error as { name?: string } | null)?.name;
    const status = (error as { $metadata?: { httpStatusCode?: number } } | null)
        ?.$metadata?.httpStatusCode;
    return name === "NotFound" || name === "NoSuchKey" || status === 404;
}

export function createStorage(config: StorageConfig): Storage {
    const client = new S3Client({
        region: "auto",
        endpoint: `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
            accessKeyId: config.R2_ACCESS_KEY_ID,
            secretAccessKey: config.R2_SECRET_ACCESS_KEY,
        },
    });

    const buckets: Record<BucketName, string> = {
        public: config.R2_PUBLIC_BUCKET,
        private: config.R2_PRIVATE_BUCKET,
    };

    const publicBase = config.R2_PUBLIC_BASE_URL.replace(/\/+$/, "");

    function publicUrl(key: StorageKey): string {
        return `${publicBase}/${key}`;
    }

    async function exists(
        bucket: BucketName,
        key: StorageKey,
    ): Promise<boolean> {
        try {
            await client.send(
                new HeadObjectCommand({ Bucket: buckets[bucket], Key: key }),
            );
            return true;
        } catch (error) {
            if (isNotFound(error)) return false;
            throw error;
        }
    }

    return {
        async put(
            bucket: BucketName,
            location: ObjectLocation,
            extension: string,
            body: Uint8Array,
            options: PutOptions,
        ): Promise<PutResult> {
            const key = storageKey(location, contentHash(body), extension);
            const url = bucket === "public" ? publicUrl(key) : null;

            // Identical bytes produce an identical key, so a second write would be
            // a no-op that costs a request. Skip it.
            if (await exists(bucket, key)) {
                return { bucket, key, publicUrl: url, deduplicated: true };
            }

            await client.send(
                new PutObjectCommand({
                    Bucket: buckets[bucket],
                    Key: key,
                    Body: body,
                    ContentType: options.contentType,
                    CacheControl:
                        options.cacheControl ??
                        (bucket === "public"
                            ? IMMUTABLE_CACHE_CONTROL
                            : PRIVATE_CACHE_CONTROL),
                }),
            );

            return { bucket, key, publicUrl: url, deduplicated: false };
        },

        async get(
            bucket: BucketName,
            key: StorageKey,
        ): Promise<StoredObject | null> {
            try {
                const response = await client.send(
                    new GetObjectCommand({ Bucket: buckets[bucket], Key: key }),
                );
                if (!response.Body) return null;
                const body = await response.Body.transformToByteArray();
                return {
                    body,
                    contentType: response.ContentType ?? null,
                    size: body.byteLength,
                };
            } catch (error) {
                if (isNotFound(error)) return null;
                throw error;
            }
        },

        exists,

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
            return getSignedUrl(
                client,
                new GetObjectCommand({ Bucket: buckets[bucket], Key: key }),
                { expiresIn: Math.ceil(expiresInSeconds) },
            );
        },

        publicUrl(key: StorageKey): string {
            return publicUrl(key);
        },

        async deleteByPrefix(
            bucket: BucketName,
            prefix: StoragePrefix,
        ): Promise<number> {
            let removed = 0;
            let continuationToken: string | undefined;

            do {
                const listed = await client.send(
                    new ListObjectsV2Command({
                        Bucket: buckets[bucket],
                        Prefix: prefix,
                        ContinuationToken: continuationToken,
                        MaxKeys: DELETE_BATCH_SIZE,
                    }),
                );

                const keys = (listed.Contents ?? [])
                    .map((object) => object.Key)
                    .filter((key): key is string => typeof key === "string");

                if (keys.length > 0) {
                    await client.send(
                        new DeleteObjectsCommand({
                            Bucket: buckets[bucket],
                            Delete: { Objects: keys.map((Key) => ({ Key })) },
                        }),
                    );
                    removed += keys.length;
                }

                continuationToken = listed.IsTruncated
                    ? listed.NextContinuationToken
                    : undefined;
            } while (continuationToken);

            return removed;
        },

        async ping(): Promise<boolean> {
            try {
                await client.send(
                    new ListObjectsV2Command({
                        Bucket: buckets.public,
                        MaxKeys: 1,
                    }),
                );
                return true;
            } catch {
                return false;
            }
        },
    };
}
