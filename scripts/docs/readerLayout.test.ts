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

const WITH_EXAMPLE = true;
const WITHOUT_EXAMPLE = false;
const ROWS = 40;
const REPOSITORY = "https://example.org/engine";
const HANGING_COLUMNS = 1;
const LIGHT_AND_DARK = /--(?:code-)?([a-z]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g;

function readerColours(): Record<"light" | "dark", Record<string, string>> {
    return JSON.parse(readFileSync(join(DOCS_FOLDER, "assets", "colours.asset.json"), "utf8")).fields;
}

function areBeside(left: ShellArea, right: ShellArea): boolean {
    return left.x + left.width <= right.x;
}

describe("the reader's shell", () => {
    for (const [name, metrics] of [["cells", CELL_METRICS], ["drawn", DRAWN_METRICS]] as const) {
        test(`${name}: the parts never overlap, the text keeps its margins and its longest line`, () => {
            for (let columns = 20; columns <= 260; columns++) {
                for (const hasStage of [WITH_EXAMPLE, WITHOUT_EXAMPLE]) {
                    const {kind, menu, page, stage, text} = shellLayoutOf({columns, rows: ROWS}, metrics, hasStage);
                    if (kind === "wide") expect(areBeside(menu, page)).toBe(true);
                    if (stage !== undefined) expect(areBeside(page, stage) && stage.x + stage.width <= columns).toBe(true);
                    expect(stage !== undefined).toBe(hasStage && kind !== "phone");
                    expect(text.columns <= metrics.mostTextColumns && text.left + text.columns <= page.width).toBe(true);
                    if (stage !== undefined) expect(text.columns >= metrics.leastTextColumns - HANGING_COLUMNS).toBe(true);
                }
            }
        });
    }

    test("phones get a bar, wide windows get the menu", () => {
        expect(shellLayoutOf({columns: 35, rows: ROWS}, DRAWN_METRICS, WITH_EXAMPLE).kind).toBe("phone");
        expect(shellLayoutOf({columns: 116, rows: ROWS}, DRAWN_METRICS, WITH_EXAMPLE).kind).toBe("wide");
        expect(shellLayoutOf({columns: 80, rows: ROWS}, CELL_METRICS, WITH_EXAMPLE).bar).toBeDefined();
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
    test("they are the plain website's", () => {
        const themes = readerColours();
        const style = readFileSync(join(__dirname, "site", "site.css"), "utf8");
        const colours = [...style.matchAll(LIGHT_AND_DARK)];
        expect(colours.length).toBe(11);
        for (const [, name, light, dark] of colours) expect({name, light: themes.light[name], dark: themes.dark[name]}).toEqual({name, light, dark});
    });

    test("the colour of the marks can be read on the page", () => {
        const {light, dark} = readerColours();
        for (const {marked, page} of [light, dark]) expect(contrast(marked.slice(1), page.slice(1))).toBeGreaterThan(LEAST_CONTRAST);
    });
});
