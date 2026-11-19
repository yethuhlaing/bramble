import { createHash } from "node:crypto";

/**
 * Key layout lives here, in the package. Call sites never concatenate
 * strings: `StorageKey` is branded, so only the builders below can produce
 * one.
 *
 *     <entity-type>/<tenant-id>/<entity-id>/<purpose>/<content-hash>.<ext>
 *
 * Hierarchical and namespaced, so any tenant-scoped deletion is a prefix
 * delete. Content-addressed, which is what makes objects immutable and
 * permits the long CDN cache lifetime.
 */

declare const keyBrand: unique symbol;

export type StorageKey = string & { readonly [keyBrand]: "storage" };
export type StoragePrefix = string & { readonly [keyBrand]: "prefix" };

export type BucketName = "public" | "private";

export type ObjectLocation = {
    /** e.g. "story", "child", "book" */
    entityType: string;
    /** The guardianship root the object belongs to. Makes deletion a prefix. */
    tenantId: string;
    entityId: string;
    /** e.g. "page-illustration", "cover", "pdf" */
    purpose: string;
};

export type ParsedKey = ObjectLocation & {
    contentHash: string;
    extension: string;
};

const SEPARATOR = "/";
/** 128 bits of SHA-256, hex. Collision risk is negligible at any plausible scale. */
const HASH_LENGTH = 32;

function segment(name: string, value: string): string {
    if (value.length === 0) {
        throw new Error(`Storage key segment "${name}" must not be empty`);
    }
    if (!/^[A-Za-z0-9._-]+$/.test(value)) {
        throw new Error(
            `Storage key segment "${name}" must match /^[A-Za-z0-9._-]+$/; received "${value}"`,
        );
    }
    return value;
}

/** SHA-256 of the body, hex-encoded and truncated to 128 bits. */
export function contentHash(body: Uint8Array): string {
    return createHash("sha256")
        .update(body)
        .digest("hex")
        .slice(0, HASH_LENGTH);
}

/**
 * Builds a content-addressed key. `extension` carries no leading dot.
 *
 * Regeneration produces different bytes, so it produces a different hash and
 * therefore a **new key**. An existing object is never overwritten.
 */
export function storageKey(
    location: ObjectLocation,
    hash: string,
    extension: string,
): StorageKey {
    return [
        segment("entityType", location.entityType),
        segment("tenantId", location.tenantId),
        segment("entityId", location.entityId),
        segment("purpose", location.purpose),
        `${segment("contentHash", hash)}.${segment("extension", extension)}`,
    ].join(SEPARATOR) as StorageKey;
}

/** Round-trips `storageKey`. Throws on anything that does not fit the layout. */
export function parseStorageKey(key: StorageKey | string): ParsedKey {
    const parts = key.split(SEPARATOR);
    if (parts.length !== 5) {
        throw new Error(
            `Malformed storage key: expected 5 segments, received ${parts.length} in "${key}"`,
        );
    }
    const [entityType, tenantId, entityId, purpose, filename] = parts as [
        string,
        string,
        string,
        string,
        string,
    ];
    const dot = filename.lastIndexOf(".");
    if (dot <= 0 || dot === filename.length - 1) {
        throw new Error(`Malformed storage key filename: "${filename}"`);
    }
    return {
        entityType,
        tenantId,
        entityId,
        purpose,
        contentHash: filename.slice(0, dot),
        extension: filename.slice(dot + 1),
    };
}

/** Everything belonging to one tenant under one entity type. */
export function tenantPrefix(
    entityType: string,
    tenantId: string,
): StoragePrefix {
    return `${segment("entityType", entityType)}${SEPARATOR}${segment("tenantId", tenantId)}${SEPARATOR}` as StoragePrefix;
}

/** Everything belonging to one entity. */
export function entityPrefix(location: {
    entityType: string;
    tenantId: string;
    entityId: string;
}): StoragePrefix {
    return `${tenantPrefix(location.entityType, location.tenantId)}${segment("entityId", location.entityId)}${SEPARATOR}` as StoragePrefix;
}

/** One purpose within one entity, e.g. every page illustration for a story. */
export function purposePrefix(location: ObjectLocation): StoragePrefix {
    return `${entityPrefix(location)}${segment("purpose", location.purpose)}${SEPARATOR}` as StoragePrefix;
}
