import { defineRelations } from "drizzle-orm";

import * as schema from "./schema";

export const relations = {
    ...defineRelations(schema),
    ...schema.authRelations,
    ...schema.storyRelations,
    ...schema.childRelations,
    ...schema.characterSheetRelations,
    ...schema.storyConversationRelations,
    ...schema.generationRelations,
};
