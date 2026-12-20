import { describe, expect, it } from "vitest";

import { activeItem, conversationHref, pageTitle } from "./nav";

/**
 * The rail and the topbar read one map of the product: three sections,
 * Home, Library, Kids. The Home is the Conversation, so its threads light
 * "Home"; a Story's or a Film's own screen is the outcome of a telling and
 * lights nothing. The old "Make" prefixes (`/stories/new`, `/films/new`)
 * are redirected at the edge and are not sections any more.
 */
describe("activeItem", () => {
    it("lights Home for the Home and for a Conversation under it", () => {
        expect(activeItem("/home")?.label).toBe("Home");
        expect(activeItem("/home/thread-1")?.label).toBe("Home");
    });

    it("lights Library and Kids for their leaves", () => {
        expect(activeItem("/library")?.label).toBe("Library");
        expect(activeItem("/library/child-1")?.label).toBe("Library");
        expect(activeItem("/children")?.label).toBe("Kids");
        expect(activeItem("/children/new")?.label).toBe("Kids");
    });

    it("lights nothing for a Story or Film screen, nor the removed Make prefixes", () => {
        expect(activeItem("/stories/story-1")).toBeNull();
        expect(activeItem("/films/film-1")).toBeNull();
        expect(activeItem("/stories/new")).toBeNull();
        expect(activeItem("/films/new")).toBeNull();
    });
});

describe("pageTitle", () => {
    it("names the Home's Conversation address", () => {
        expect(pageTitle("/home")).toBe("Home");
        expect(pageTitle("/home/thread-1")).toBe("Conversation");
    });

    it("keeps the Story and Film leaves' titles", () => {
        expect(pageTitle("/stories/story-1")).toBe("Your story");
        expect(pageTitle("/films/film-1")).toBe("Your film");
    });

    it("falls back to the brand for a path outside the sections", () => {
        expect(pageTitle("/nowhere")).toBe("Bramble");
    });
});

describe("conversationHref", () => {
    it("puts every Conversation under the Home", () => {
        expect(conversationHref("thread-1")).toBe("/home/thread-1");
    });
});
