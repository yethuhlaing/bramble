import type { z } from "zod";

/**
 * Deterministically synthesises a value satisfying a zod schema, seeded by a
 * string. Used only by the fake: it is what lets a test call a faked model
 * with its real output schema and get back something that parses, without
 * hand-writing a stub for every shape.
 *
 * Unsupported shapes throw, which is the right failure: a test then registers
 * an explicit stub instead of silently receiving a wrong-shaped value.
 */

/** FNV-1a. Small, stable, and good enough to key deterministic output. */
export function seedOf(input: string): number {
    let hash = 0x811c9dc5;
    for (let index = 0; index < input.length; index += 1) {
        hash ^= input.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
}

type Def = {
    type: string;
    shape?: Record<string, unknown>;
    element?: unknown;
    innerType?: unknown;
    options?: unknown[];
    entries?: Record<string, string | number>;
    values?: Array<string | number | boolean | null>;
    valueType?: unknown;
    keyType?: unknown;
    items?: unknown[];
    defaultValue?: unknown;
};

function defOf(schema: unknown): Def {
    const def = (schema as { _zod?: { def?: Def } })?._zod?.def;
    if (!def) {
        throw new Error("Not a zod v4 schema: no `_zod.def` present");
    }
    return def;
}

function synth(schema: unknown, seed: number, path: string): unknown {
    const def = defOf(schema);

    switch (def.type) {
        case "string":
            return path
                ? `${path}-${seed.toString(36)}`
                : `text-${seed.toString(36)}`;
        case "number":
            return seed % 1000;
        case "int":
        case "bigint":
            return def.type === "bigint" ? BigInt(seed % 1000) : seed % 1000;
        case "boolean":
            return seed % 2 === 0;
        case "date":
            return new Date(seed * 1000);
        case "null":
            return null;
        case "undefined":
        case "void":
            return undefined;
        case "any":
        case "unknown":
            return `unknown-${seed.toString(36)}`;
        case "literal": {
            const values = def.values ?? [];
            if (values.length === 0)
                throw new Error("Literal schema has no values");
            return values[0];
        }
        case "enum": {
            const entries = Object.values(def.entries ?? {});
            if (entries.length === 0)
                throw new Error("Enum schema has no entries");
            return entries[seed % entries.length];
        }
        case "optional":
        case "nullable":
        case "readonly":
        case "nonoptional":
            return synth(def.innerType, seed, path);
        case "default":
        case "prefault":
            return typeof def.defaultValue === "function"
                ? (def.defaultValue as () => unknown)()
                : def.defaultValue;
        case "array": {
            // Two elements: enough to catch a caller that assumes exactly one.
            return [
                synth(def.element, seed, `${path}-0`),
                synth(def.element, seed + 1, `${path}-1`),
            ];
        }
        case "tuple":
            return (def.items ?? []).map((item, index) =>
                synth(item, seed + index, `${path}-${index}`),
            );
        case "object": {
            const shape = def.shape ?? {};
            const result: Record<string, unknown> = {};
            for (const [key, value] of Object.entries(shape)) {
                result[key] = synth(
                    value,
                    seedOf(`${path}.${key}:${seed}`),
                    key,
                );
            }
            return result;
        }
        case "record": {
            const key = String(synth(def.keyType, seed, "key"));
            return { [key]: synth(def.valueType, seed + 1, "value") };
        }
        case "union": {
            const options = def.options ?? [];
            if (options.length === 0)
                throw new Error("Union schema has no options");
            return synth(options[seed % options.length], seed, path);
        }
        default:
            throw new Error(
                `The fake cannot synthesise a value for zod type "${def.type}". Register an explicit stub for this call instead.`,
            );
    }
}

export function synthesise<Schema extends z.ZodType>(
    schema: Schema,
    seedInput: string,
): z.infer<Schema> {
    const value = synth(schema, seedOf(seedInput), "");
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
        throw new Error(
            `The fake synthesised a value that does not satisfy the supplied schema. Register an explicit stub for this call. Issues: ${JSON.stringify(parsed.error.issues)}`,
        );
    }
    return parsed.data as z.infer<Schema>;
}
