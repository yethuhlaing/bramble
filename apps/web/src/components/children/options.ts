import type {
    ComfortIcon,
    PetIcon,
} from "@bramble/ui/components/brand/world-icons";
import type {
    HairLength,
    HairTexture,
} from "@bramble/ui/components/brand/child-character";

/**
 * The visual answers the profile builder offers (W4).
 *
 * Every appearance trait is stored as the plain words a Guardian pointed at
 * ("deep brown", "coily", "shoulder-length"), because those same words go into
 * the Character Sheet prompt later. The swatch beside each one is a palette
 * token, so the preview and the picker can never drift apart.
 *
 * ADR 0005: this list is the *entire* source of a Child's likeness. There is
 * no upload here and there must never be one.
 */

export type SwatchOption = {
    /** What is stored on the Profile, and what the generator reads. */
    value: string;
    /** What the Guardian sees under the swatch. */
    label: string;
    /** A `--skin-*` / `--hair-*` / `--eye-*` token. */
    colour: string;
};

export const SKIN_TONES: SwatchOption[] = [
    { value: "porcelain", label: "Porcelain", colour: "var(--skin-porcelain)" },
    { value: "light", label: "Light", colour: "var(--skin-light)" },
    { value: "olive", label: "Olive", colour: "var(--skin-olive)" },
    { value: "tan", label: "Tan", colour: "var(--skin-tan)" },
    { value: "brown", label: "Brown", colour: "var(--skin-brown)" },
    { value: "deep brown", label: "Deep brown", colour: "var(--skin-deep)" },
];

export const HAIR_COLOURS: SwatchOption[] = [
    { value: "black", label: "Black", colour: "var(--hair-black)" },
    {
        value: "dark brown",
        label: "Dark brown",
        colour: "var(--hair-dark-brown)",
    },
    { value: "brown", label: "Brown", colour: "var(--hair-brown)" },
    { value: "auburn", label: "Auburn", colour: "var(--hair-auburn)" },
    { value: "red", label: "Red", colour: "var(--hair-red)" },
    { value: "blonde", label: "Blonde", colour: "var(--hair-blonde)" },
    { value: "sandy", label: "Sandy", colour: "var(--hair-sandy)" },
    { value: "white", label: "White", colour: "var(--hair-grey)" },
];

export const EYE_COLOURS: SwatchOption[] = [
    { value: "brown", label: "Brown", colour: "var(--eye-brown)" },
    { value: "hazel", label: "Hazel", colour: "var(--eye-hazel)" },
    { value: "green", label: "Green", colour: "var(--eye-green)" },
    { value: "blue", label: "Blue", colour: "var(--eye-blue)" },
    { value: "grey", label: "Grey", colour: "var(--eye-grey)" },
];

export const HAIR_TEXTURE_OPTIONS: {
    value: string;
    label: string;
    preview: HairTexture;
}[] = [
    { value: "straight", label: "Straight", preview: "straight" },
    { value: "wavy", label: "Wavy", preview: "wavy" },
    { value: "curly", label: "Curly", preview: "curly" },
    { value: "coily", label: "Coily", preview: "coily" },
];

export const HAIR_LENGTH_OPTIONS: {
    value: string;
    label: string;
    preview: HairLength;
}[] = [
    { value: "shaved", label: "Shaved", preview: "none" },
    { value: "short", label: "Short", preview: "short" },
    { value: "shoulder-length", label: "To the shoulder", preview: "shoulder" },
    { value: "long", label: "Long", preview: "long" },
];

/** Traits drawn with pride, never hidden or softened (ADR 0005). */
export const APPEARANCE_MARKS = [
    { key: "glasses", label: "Glasses" },
    { key: "freckles", label: "Freckles" },
    { key: "wheelchair", label: "Wheelchair" },
    { key: "hearingAid", label: "Hearing aid" },
    { key: "prosthetic", label: "Prosthetic" },
    { key: "birthmark", label: "Birthmark" },
    { key: "feedingTube", label: "Feeding tube" },
] as const;

export type AppearanceMarkKey = (typeof APPEARANCE_MARKS)[number]["key"];

export const AGE_BAND_OPTIONS = [
    { value: "2-4", label: "2 to 4", hint: "Short stories, big pictures." },
    { value: "5-7", label: "5 to 7", hint: "A little plot, still read aloud." },
    {
        value: "8-10",
        label: "8 to 10",
        hint: "Longer stories they read alone.",
    },
] as const;

export const READING_LEVEL_OPTIONS = [
    {
        value: "pre_reader",
        label: "Not reading yet",
        hint: "Someone reads to them.",
    },
    {
        value: "early_reader",
        label: "Just starting",
        hint: "Short words, lots of help.",
    },
    {
        value: "developing_reader",
        label: "Getting there",
        hint: "Reads a page, asks for the hard words.",
    },
    {
        value: "independent_reader",
        label: "Reads alone",
        hint: "Happy with a whole chapter.",
    },
] as const;

export const PRONOUN_OPTIONS = ["she/her", "he/him", "they/them"] as const;

/** The pet species a picture exists for; anything else is typed in. */
export const PET_SPECIES: { icon: PetIcon; species: string; label: string }[] =
    [
        { icon: "dog", species: "dog", label: "Dog" },
        { icon: "cat", species: "cat", label: "Cat" },
        { icon: "rabbit", species: "rabbit", label: "Rabbit" },
        { icon: "bird", species: "bird", label: "Bird" },
        { icon: "fish", species: "fish", label: "Fish" },
        { icon: "hamster", species: "hamster", label: "Hamster" },
    ];

/** Comfort objects, as a picture plus the words stored on the Profile. */
export const COMFORT_OBJECTS: {
    icon: ComfortIcon;
    value: string;
    label: string;
}[] = [
    { icon: "teddy", value: "a teddy bear", label: "Teddy" },
    { icon: "blanket", value: "a soft blanket", label: "Blanket" },
    { icon: "pillow", value: "a favourite pillow", label: "Pillow" },
    { icon: "toy_car", value: "a little toy car", label: "Toy car" },
    { icon: "dinosaur", value: "a toy dinosaur", label: "Dinosaur" },
    { icon: "storybook", value: "a well-worn storybook", label: "Storybook" },
];

export const FAMILY_STRUCTURE_OPTIONS = [
    { value: "single_parent", label: "One grown-up" },
    { value: "two_mums", label: "Two mums" },
    { value: "two_dads", label: "Two dads" },
    { value: "grandparent_raised", label: "Grandparent" },
    { value: "foster", label: "Foster or adoptive" },
    { value: "blended", label: "Blended" },
] as const;

/** Starting points for the Sensitivities step — tapped, never pre-applied. */
export const COMMON_TOPICS_TO_AVOID = [
    "hospitals",
    "death of a pet",
    "thunderstorms",
    "getting lost",
    "the dark",
    "injections",
    "dogs",
    "separation at bedtime",
];

export function colourFor(
    options: SwatchOption[],
    value: string,
    fallback: string,
): string {
    return options.find((option) => option.value === value)?.colour ?? fallback;
}
