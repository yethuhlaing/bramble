export type { StorageConfig } from "./config";
export { createStorage } from "./r2";
export {
    createFakeStorage,
    type FakeStorage,
    type FakeStorageOptions,
} from "./fake";
export {
    contentHash,
    entityPrefix,
    parseStorageKey,
    purposePrefix,
    storageKey,
    tenantPrefix,
    type BucketName,
    type ObjectLocation,
    type ParsedKey,
    type StorageKey,
    type StoragePrefix,
} from "./keys";
export type { PutOptions, PutResult, Storage, StoredObject } from "./types";
