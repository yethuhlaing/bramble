/**
 * Product copy for the data promises (S15). These are conversion levers, not
 * fine print: W7 renders them prominently wherever a Guardian decides whether
 * to trust us with a Child's world.
 *
 * The claims are backed by code, and checked: no-photo by ADR 0005 and the
 * router-wide test in packages/api, deletion by the per-Child purge
 * (ADR 0001). Change the behaviour and this copy together, or not at all.
 */
export const DATA_PROMISES = {
    noTraining:
        "Your child's details are never used to train AI models. Not ours, not anyone's. That covers everything: their profile, the words your family uses, what you tell us about how they cope, and whether a story helped.",
    noPhotos:
        "No photos, ever. There is nowhere to upload one. Your child's hero is drawn from the traits you describe, nothing else.",
    oneClickDelete:
        "Delete your child's data in one click. Profile, stories, books and images — everything, gone for good.",
} as const;
