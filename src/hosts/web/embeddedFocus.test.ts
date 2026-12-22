import {describe, expect, test} from "../../engine/testing/harness";
import {focusGameWithPage, focusIsInEmbeddingPage} from "./embeddedFocus";
import type {FocusView} from "./embeddedFocus";

const FOCUSED = true;
const UNFOCUSED = false;
const PARENT_PAGE = {};
const BODY = {};
const CANVAS = {};
const TEXT_AREA = {};
const CONTAINER = {contains: (element: unknown) => element === CANVAS || element === TEXT_AREA};

class PageView implements FocusView {
    public readonly parent: unknown;
    public readonly document;
    public readonly listeners = new Set<() => void>();

    public constructor(focused: boolean, parentOrNoneAtTop?: unknown) {
        this.parent = parentOrNoneAtTop ?? this;
        this.document = {activeElement: BODY as unknown, hasFocus: () => focused};
    }

    public addEventListener(_type: "focus", listener: () => void): void {
        this.listeners.add(listener);
    }

    public removeEventListener(_type: "focus", listener: () => void): void {
        this.listeners.delete(listener);
    }

    public focus(): void {
        for (const listener of [...this.listeners]) listener();
    }
}

describe("the focus of an embedded game", () => {
    test("belongs to the embedding page only while the game's frame is embedded and unfocused", () => {
        expect(focusIsInEmbeddingPage(new PageView(UNFOCUSED, PARENT_PAGE))).toBe(true);
        expect(focusIsInEmbeddingPage(new PageView(FOCUSED, PARENT_PAGE))).toBe(false);
        expect(focusIsInEmbeddingPage(new PageView(UNFOCUSED))).toBe(false);
        expect(focusIsInEmbeddingPage(new PageView(FOCUSED))).toBe(false);
    });

    test("goes to the game each time its page is focused, and not before", () => {
        const view = new PageView(UNFOCUSED, PARENT_PAGE);
        let focuses = 0;
        const stop = focusGameWithPage(view, CONTAINER, () => focuses++);
        expect(focuses).toBe(0);
        view.focus();
        view.focus();
        expect(focuses).toBe(2);
        stop();
        view.focus();
        expect([focuses, view.listeners.size]).toEqual([2, 0]);
    });

    test("stays on the game's own element when that has it, such as its text input", () => {
        const view = new PageView(FOCUSED, PARENT_PAGE);
        let focuses = 0;
        focusGameWithPage(view, CONTAINER, () => focuses++);
        view.document.activeElement = TEXT_AREA;
        view.focus();
        expect(focuses).toBe(0);
    });
});
