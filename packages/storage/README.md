# `@cartoon/storage`

Cloudflare R2 behind a `Storage` interface, reached over the S3-compatible
protocol. **Nothing outside this package imports an S3 client.**

R2 is chosen for zero egress fees. This product expects assets to be re-read
many times per purchase, which makes egress the dominant storage cost on any
metered provider. That property should not be traded away casually.

The factory takes an explicit typed config object. This package never reads
`process.env` and never imports the application's generated `ENV`.

## Two buckets

| Bucket    | Reached by                          | Cache lifetime      |
| --------- | ----------------------------------- | ------------------- |
| `public`  | CDN hostname (`R2_PUBLIC_BASE_URL`) | One year, immutable |
| `private` | Short-lived signed URL only         | `no-store`          |

`publicUrl` exists only for the public bucket. The private bucket has no
public URL by design; `signedUrl` is the only way in.

## Key layout

```
<entity-type>/<tenant-id>/<entity-id>/<purpose>/<content-hash>.<ext>
```

Hierarchical and namespaced, so **any tenant-scoped deletion is a prefix
delete** — which is what makes the data-rights work tractable later rather
than a scan.

```ts
tenantPrefix("story", childId); // story/<child>/
entityPrefix({ entityType: "story", tenantId, entityId }); // story/<child>/<story>/
purposePrefix({ ...location, purpose: "page-art" }); // story/<child>/<story>/page-art/
```

`StorageKey` and `StoragePrefix` are branded types. A plain string is not
assignable to either, so call sites cannot concatenate a key — they cannot
write one at all. `parseStorageKey` round-trips any built key back to its
components.

## Content addressing

Filenames are the SHA-256 of the body, hex, truncated to 128 bits. This is
what makes objects immutable and permits the long CDN cache lifetime.

`put` takes the object's **location and bytes, never its filename**, and
computes the hash itself. A caller therefore cannot write mismatched content
under an existing key.

- Identical bytes produce an identical key, and the write is skipped
  (`deduplicated: true`).
- Different bytes produce a **different key**. Regeneration writes a new
  object; it never overwrites an existing one.

```ts
const { key, publicUrl } = await storage.put(
    "public",
    {
        entityType: "story",
        tenantId: childId,
        entityId: storyId,
        purpose: "page-art",
    },
    "png",
    bytes,
    { contentType: "image/png" },
);
```

Because a regenerated illustration lands at a new key, the previous one stays
readable until something deletes it — which is what makes single-page
regeneration safe to offer, and what keeps a CDN that has already cached the
old URL from serving stale content under a new identity.

## Testing

`createFakeStorage()` implements the same `Storage` interface in memory. It
adds `keys()` for asserting on layout and `signed` for asserting on signed-URL
lifetimes. Tests get it through the harness in `@cartoon/api/testing`.
