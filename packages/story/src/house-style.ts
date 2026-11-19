/**
 * The single global House Style (GLOSSARY: no style picker).
 *
 * Every illustration — the Character Sheet and every Page after it — is
 * rendered with this one LoRA, applied by identifier through
 * `@cartoon/ai`'s `lora` input. One constant, one place to change it, and
 * nothing in any router or UI lets a caller choose a different style.
 */
export const HOUSE_STYLE = {
    id: "cartoon/house-style-storybook-v1",
    scale: 1,
} as const satisfies { id: string; scale?: number };
