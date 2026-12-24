import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {CELL_METRICS, DRAWN_METRICS} from "../../docs/scripts/look/readerMetrics";
import {ReaderHistory} from "../../docs/scripts/navigation/readerHistory";
import {shellLayoutOf} from "../../docs/scripts/shell/shellLayout";
import type {ShellArea} from "../../docs/scripts/shell/shellLayout";
import {codeSpansOf} from "../../docs/scripts/text/codeLines";
import {columnWidths} from "../../docs/scripts/text/columnWidths";
import {linkTargetOf} from "../../docs/scripts/text/linkTarget";
import {DOCS_FOLDER} from "./docsFiles";
import {contrast, LEAST_CONTRAST} from "./testing/contrast";

const ROWS = 40;
const LOW_ROWS = 18;
const REPOSITORY = "https://example.org/engine";
const HANGING_COLUMNS = 1;
const TEXTS_BY_BACKGROUND: readonly (readonly [behind: string, texts: readonly string[]])[] = [
    ["page", ["text", "strong", "quiet", "link", "accent", "marked"]],
    ["raised", ["text", "strong", "quiet", "link", "accent", "marked", "comment", "keyword", "string", "number"]],
    ["hovered", ["text", "strong", "quiet", "link"]],
    ["line", ["text", "strong", "link"]],
    ["value", ["valueText"]],
    ["action", ["actionText"]],
    ["link", ["page"]],
    ["text", ["page"]],
];

function readerColours(): Record<"light" | "dark", Record<string, string>> {
    return JSON.parse(readFileSync(join(DOCS_FOLDER, "assets", "colours.asset.json"), "utf8")).fields;
}

function areBeside(left: ShellArea, right: ShellArea): boolean {
    return left.x + left.width <= right.x;
}

describe("the reader's shell", () => {
    for (const [name, metrics] of [["cells", CELL_METRICS], ["drawn", DRAWN_METRICS]] as const) {
        test(`${name}: the parts never overlap, the text keeps its margins and its longest line`, () => {
            for (const sideMenu of ["shown", "hidden"] as const) for (let columns = 20; columns <= 260; columns++) {
                const {kind, menu, page, text, opening} = shellLayoutOf({columns, rows: ROWS}, metrics, sideMenu);
                if (kind === "wide" && sideMenu === "shown") expect(areBeside(menu, page)).toBe(true);
                if (kind === "wide" && sideMenu === "hidden") expect(page.x === 0 && opening.left >= Math.floor(metrics.menuShowColumns)).toBe(true);
                expect(text.columns <= metrics.mostTextColumns && text.left > 0 && text.left + text.columns < page.width).toBe(true);
                expect(opening.columns >= text.columns && opening.columns <= metrics.mostOpeningColumns && opening.left > 0 && opening.left + opening.columns < page.width).toBe(true);
                if (kind !== "phone") expect(text.columns >= metrics.leastTextColumns - HANGING_COLUMNS).toBe(true);
            }
        });
    }

    test("phones get a bar, wide windows get the menu", () => {
        expect(shellLayoutOf({columns: 35, rows: ROWS}, DRAWN_METRICS, "shown").kind).toBe("phone");
        expect(shellLayoutOf({columns: 116, rows: ROWS}, DRAWN_METRICS, "shown").kind).toBe("wide");
        expect(shellLayoutOf({columns: 116, rows: LOW_ROWS}, DRAWN_METRICS, "shown").kind).toBe("tablet");
        expect(shellLayoutOf({columns: 60, rows: ROWS}, CELL_METRICS, "shown").bar).toBeDefined();
    });
});

describe("the reader's text", () => {
    test("long code lines continue below, indented, and lose nothing", () => {
        const code = "    private readonly _players = this.createEntityQuery([PlayerMovement, LocalPosition]);\nconst short = 1;";
        for (const columns of [20, 35, 50, 66]) {
            const text = codeSpansOf("ts", code, columns).map(span => span.text).join(""), lines = text.split("\n");
            for (const line of lines) expect(line.length <= columns + HANGING_COLUMNS).toBe(true);
            expect(text.replace(/\s/g, "")).toBe(code.replace(/\s/g, ""));
            expect(lines[1].startsWith("        ") || columns === 20).toBe(true);
        }
        expect(codeSpansOf("ts", code, 200).map(span => span.text).join("")).toBe(code);
    });

    test("a long name moves to the next line as a whole", () => {
        expect(codeSpansOf("ts", "import {BeforeTranslationSystemGroup, Component} from 'x';", 35).map(span => span.text).join("").split("\n")[1].trimEnd()).toBe("    BeforeTranslationSystemGroup,");
    });

    test("table columns share the room, and none are given when words don't fit", () => {
        expect(columnWidths([{least: 4, wanted: 10}, {least: 4, wanted: 10}], 30, 2)).toEqual([10, 10]);
        expect(columnWidths([{least: 5, wanted: 10}, {least: 5, wanted: 30}], 32, 2)).toEqual([8, 21]);
        expect(columnWidths([{least: 20, wanted: 30}, {least: 20, wanted: 30}], 32, 2)).toBeUndefined();
    });

    test("links lead to pages, the web or the repository", () => {
        const from = "guides/physics";
        expect(linkTargetOf(from, "../start/first-game.md#add-a-coin", REPOSITORY)).toEqual({kind: "page", place: {address: "start/first-game", heading: "add-a-coin"}});
        expect(linkTargetOf(from, "#colliders", REPOSITORY)).toEqual({kind: "page", place: {address: from, heading: "colliders"}});
        expect(linkTargetOf(from, "https://bun.sh", REPOSITORY)).toEqual({kind: "outside", url: "https://bun.sh"});
        expect(linkTargetOf(from, "../../src/engine/index.ts#L3", REPOSITORY)).toEqual({kind: "outside", url: `${REPOSITORY}/blob/HEAD/src/engine/index.ts#L3`});
        expect(linkTargetOf(from, "../examples/flock/scripts/sheep.ts", REPOSITORY)).toEqual({kind: "outside", url: `${REPOSITORY}/blob/HEAD/docs/examples/flock/scripts/sheep.ts`});
        expect(linkTargetOf(from, "../../../secret", REPOSITORY)).toEqual({kind: "unknown"});
        expect(linkTargetOf(from, "javascript:alert(1)", REPOSITORY)).toEqual({kind: "unknown"});
    });
});

describe("the reader's history", () => {
    test("visiting forgets what lay ahead, going back keeps the position", () => {
        const history = new ReaderHistory({address: "a", heading: ""});
        history.current.position = {block: 3, fraction: 0.5};
        history.visit({address: "b", heading: ""});
        history.step(-1);
        expect(history.current).toEqual({place: {address: "a", heading: ""}, position: {block: 3, fraction: 0.5}});
        expect(history.canGoForward).toBe(true);
        history.visit({address: "c", heading: ""});
        expect(history.canGoForward).toBe(false);
        history.step(1);
        expect(history.current.place.address).toBe("c");
    });
});

describe("the reader's colours", () => {
    test("every text can be read on what is behind it", () => {
        for (const [theme, colours] of Object.entries(readerColours())) {
            for (const [behind, texts] of TEXTS_BY_BACKGROUND) {
                const unreadable = texts.filter(text => contrast(colours[text].slice(1), colours[behind].slice(1)) < LEAST_CONTRAST);
                expect({theme, behind, unreadable}).toEqual({theme, behind, unreadable: []});
            }
        }
    });
});
