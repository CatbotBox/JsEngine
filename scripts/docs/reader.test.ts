import {readFileSync} from "fs";
import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {TextFile} from "../../src/engine/assets";
import type {Entity} from "../../src/engine/core";
import {Key, PointerKind} from "../../src/engine/input";
import {markdownText} from "../../src/engine/markdown";
import type {MarkdownBlock} from "../../src/engine/markdown";
import type {FileSource} from "../../src/engine/platform";
import {AssetFiles} from "../../src/engine/project";
import {UiFocus, UiLayoutHooks, UiRect, UiScroll, UiText, UiTextField, UiTreeIndex, uiTextMetricsOf} from "../../src/engine/ui";
import {UiRichText} from "../../src/engine/ui/richText";
import {InlineText, NO_LINK} from "../../docs/scripts/flow/inlineText";
import {WorldSurface} from "../../docs/scripts/live/components";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {headingReadIn} from "../../docs/scripts/page/pagePosition";
import {PageLink, ReaderAction, ReaderButton, ReaderShell} from "../../docs/scripts/shell/components";
import {exampleMarkerOf} from "../../docs/scripts/text/exampleMarker";
import {readTarget} from "../../docs/scripts/text/linkTarget";
import {PageTexts, pageTextsOf} from "../../docs/scripts/text/pageTexts";
import {DocsPage as MenuPage} from "../../docs/generated/resources";
import {readDocsContent} from "./docsPages";
import type {DocsPage} from "./docsPages";
import {runExampleOnPixels, stopExampleWorlds} from "./exampleRun";
import type {WorldPreparation} from "./exampleRun";
import {ReaderRun, runReader} from "./testing/readerRun";
import type {ReaderBackend} from "./testing/readerRun";

afterEach(stopExampleWorlds);

const BACKENDS: readonly ReaderBackend[] = ["cells", "pixels"];
const WIDTHS_COLUMNS: readonly number[] = [48, 100, 160];
const PHONE = {columns: 36, rows: 38};
const WIDE = {columns: 160};
const ROUNDING_UNITS = 0.01;
const RUN_TIMEOUT_MS = 60000;
const IDLE_TICKS = 30;
const TICKS_TO_DRAW_AGAIN = 5;
const MOST_TAB_PRESSES = 8;
const TICKS_OF_A_SLOW_FETCH = 60;
const KINDS_SHOWN = 8;
const ALL_KINDS = `# Kinds

Some **bold**, *slanted* and \`code\` text with a [link](https://bun.sh).

- a point that is long enough to go on in a second line on the narrow windows
  - an inner point

1. a step

> a quote that is long enough to go on in a second line on the narrow windows

| Motion type | Moved by | Use it for |
| --- | --- | --- |
| \`Kinematic\` | its velocity only; nothing can push it | lifts, doors |

---

\`\`\`ts
export class PlayerMovementSystem extends System { onUpdate(): void { this.moveEveryPlayer(this.world.time.deltaTime); } }
\`\`\`
`;
const {pages} = readDocsContent();
const [firstPage, secondPage] = pages;
const IDEAS_PAGE = "ideas/entities-components-systems";

function standsForExample(before: MarkdownBlock | undefined): boolean {
    return before?.kind === "comment" && exampleMarkerOf(before.text) !== undefined;
}

function isCode({spans}: Readonly<UiRichText>): boolean {
    return spans.every(({font}) => font === "code");
}

function showOnly(text: string): WorldPreparation {
    const files = {exists: () => true, readText: () => text} as unknown as FileSource;
    return world => void world.resources.insert(new PageTexts([Object.assign(new MenuPage(), {address: "kinds", title: "Kinds", text: new TextFile("kinds.md", files)})], () => undefined));
}

function headingTexts(page: DocsPage): readonly string[] {
    return page.blocks.flatMap(block => block.kind === "heading" ? [markdownText(block.spans)] : []);
}

function shownHeadings(run: ReaderRun): readonly string[] {
    const wanted = new Set(headingTexts(pages.find(page => page.address === run.address)!));
    const blocks = run.shown.built.blocks.filter(block => block.headingId !== undefined);
    const tree = run.world.resources.get(UiTreeIndex);
    return blocks.map(({entity}) => {
        const node = tree.indexOf(entity);
        const text = tree.entities.slice(node, tree.subtreeEnd[node]).flatMap(inner => run.component(inner, UiRichText)?.spans.map(span => span.text).join("").trim() ?? []).join(" ");
        return wanted.has(text) ? text : "";
    });
}

function linksOf(run: ReaderRun): readonly Entity[] {
    return run.shownWith(InlineText).filter(entity => run.component(entity, InlineText).link !== NO_LINK);
}

function worldsOf(page: DocsPage): number {
    return page.blocks.filter((block, index) => block.kind === "comment" && exampleMarkerOf(block.text) !== undefined && page.blocks[index + 1]?.kind === "image").length;
}

function scrolled(run: ReaderRun): number {
    return run.component(run.shown.scroller, UiScroll).scrollY;
}

describe("the documentation reader", () => {
    for (const backend of BACKENDS) {
        for (const columns of WIDTHS_COLUMNS) {
            test(`every page builds on ${backend} at ${columns} columns, with its headings in order and no text wider than its place`, async () => {
                for (const page of pages) {
                    const run = await runReader(backend, {columns, query: `page=${page.address}`});
                    expect(run.address).toBe(page.address);
                    expect(shownHeadings(run)).toEqual(headingTexts(page));
                    const {text, opening} = run.shown.layout, {x: start} = run.component(run.shown.scroller, UiRect);
                    for (const entity of run.shownWith(UiRichText)) {
                        const {x, width} = screenRectOf(run.world, entity), room = isCode(run.component(entity, UiRichText)) ? opening : text;
                        expect(x + width <= start + room.left + room.columns + ROUNDING_UNITS).toBe(true);
                    }
                    expect(run.shownWith(WorldSurface).length).toBe(worldsOf(page));
                }
            }, RUN_TIMEOUT_MS);
        }
    }

    for (const backend of BACKENDS) {
        for (const columns of WIDTHS_COLUMNS) {
            test(`every kind of block fits on ${backend} at ${columns} columns`, async () => {
                const run = await runReader(backend, {columns, prepare: showOnly(ALL_KINDS)});
                expect(run.shown.built.blocks.length).toBe(KINDS_SHOWN);
                const {article, layout: {opening}} = run.shown, tree = run.world.resources.get(UiTreeIndex), node = tree.indexOf(article);
                const right = screenRectOf(run.world, article).x + opening.left + opening.columns;
                for (const entity of tree.entities.slice(node + 1, tree.subtreeEnd[node])) {
                    const {x, width} = screenRectOf(run.world, entity);
                    expect(x + width <= right + ROUNDING_UNITS).toBe(true);
                }
                for (const {entity} of run.shown.built.blocks) expect(screenRectOf(run.world, entity).height).toBeGreaterThan(0);
            });
        }
    }

    test("a page that is not in the menu can't be opened", async () => {
        const run = await runReader("cells", {...WIDE, query: "page=plans/secret"});
        expect(run.address).toBe(firstPage.address);
        run.reader.open({address: "../README", heading: ""});
        run.run.runTicks(IDLE_TICKS);
        expect(run.address).toBe(firstPage.address);
    });

    test("every link of a page leads to a shown page or to a web address", async () => {
        for (const page of pages) {
            const run = await runReader("cells", {...WIDE, query: `page=${page.address}`});
            for (const entity of linksOf(run)) {
                const target = readTarget(run.component(entity, InlineText).link);
                expect(target.kind === "page" ? pageTextsOf(run.world).isKnown(target.place.address) : target.kind).toBe(target.kind === "page" ? true : "outside");
            }
        }
    });

    test("the menu, the neighbours below the text and Tab with Enter open pages", async () => {
        const run = await runReader("pixels", WIDE);
        const entry = run.shownWith(PageLink).findLast(entity => run.component(entity, PageLink).address === secondPage.address)!;
        run.click(entry);
        expect(run.address).toBe(secondPage.address);
        run.press(Key.End);
        const previous = run.shownWith(PageLink).find(entity => run.component(entity, PageLink).address === firstPage.address)!;
        run.click(previous);
        expect(run.address).toBe(firstPage.address);
        run.press(Key.N);
        expect(run.address).toBe(secondPage.address);
    });

    test("a button hides the menu beside the text, another brings it back, and the place in the text stays", async () => {
        const run = await runReader("pixels", WIDE), shell = run.component(run.shownWith(ReaderShell)[0], ReaderShell);
        run.press(Key.End);
        const heading = headingReadIn(run.world, run.shown), pageLeft = (): number => run.component(shell.page, UiRect).x;
        expect(pageLeft()).toBeGreaterThan(0);
        run.click(shell.menuClose);
        expect([pageLeft(), run.shownWith(ReaderButton).includes(shell.menuClose), headingReadIn(run.world, run.shown)]).toEqual([0, false, heading]);
        run.world.resources.get(UiFocus).focus(shell.menuShow);
        run.press(Key.Enter);
        expect(pageLeft()).toBeGreaterThan(0);
        expect([run.world.resources.get(UiFocus).focused, run.shownWith(ReaderButton).includes(shell.menuShow)]).toEqual([shell.menuClose, false]);
    });

    test("Tab reaches the links of the text and Enter opens the focused one", async () => {
        const run = await runReader("pixels", WIDE), {world} = run;
        const isPageLink = (entity: Entity): boolean => linksOf(run).includes(entity) && readTarget(run.component(entity, InlineText).link).kind === "page";
        for (let presses = 0; presses < MOST_TAB_PRESSES && !(world.entityManager.exists(world.resources.get(UiFocus).focused) && isPageLink(world.resources.get(UiFocus).focused)); presses++) run.press(Key.Tab);
        const rect = screenRectOf(world, world.resources.get(UiFocus).focused), view = run.component(run.shown.scroller, UiRect);
        expect(rect.y >= view.y && rect.y + rect.height <= view.y + view.height + ROUNDING_UNITS).toBe(true);
        run.press(Key.Enter);
        expect(run.address).toBe(secondPage.address);
    });

    test("the first Tab goes to what is on the screen, not to the top of the page", async () => {
        const run = await runReader("pixels", {...WIDE, query: "page=guides/physics"}), {world} = run;
        run.press(Key.PageDown);
        run.run.runTicks(IDLE_TICKS);
        const before = scrolled(run);
        run.press(Key.Tab);
        run.run.runTicks(IDLE_TICKS);
        const rect = screenRectOf(world, world.resources.get(UiFocus).focused), view = run.component(run.shown.scroller, UiRect);
        expect(before).toBeGreaterThan(0);
        expect([scrolled(run), rect.y >= view.y, rect.y < view.y + view.height]).toEqual([before, true, true]);
    });

    test("a link to a heading opens the page at the heading", async () => {
        const heading = secondPage.blocks.filter(block => block.kind === "heading")[2];
        const run = await runReader("pixels", WIDE);
        run.reader.open({address: secondPage.address, heading: heading.id});
        run.run.runTicks(IDLE_TICKS);
        const block = run.shown.built.blocks.find(({headingId}) => headingId === heading.id)!;
        const rows = run.component(block.entity, UiRect).y + block.gapRows - run.component(run.shown.scroller, UiRect).y;
        expect(rows >= 0 && rows < 2).toBe(true);
    });

    test("going back returns to the place in the text", async () => {
        const run = await runReader("pixels", WIDE);
        run.press(Key.PageDown);
        run.press(Key.PageDown);
        const before = scrolled(run);
        expect(before).toBeGreaterThan(0);
        run.press(Key.N);
        expect(scrolled(run)).toBe(0);
        run.press(Key.Left, {alt: true});
        expect(run.address).toBe(firstPage.address);
        expect(scrolled(run)).toBeCloseTo(before, 1);
    });

    test("search finds a word on another page and opens its section", async () => {
        const run = await runReader("cells", WIDE);
        run.press(Key.Slash);
        run.type("command buffer");
        run.press(Key.Enter);
        expect(run.address).toBe(IDEAS_PAGE);
        expect(run.reader.history.current.place.heading).toBe("changing-what-an-entity-does");
        expect(run.reader.panel).toBe("none");
    });

    test("Escape closes the search and the next search starts empty", async () => {
        const run = await runReader("cells", WIDE);
        run.press(Key.Slash);
        run.type("coin");
        run.press(Key.Escape);
        expect(run.reader.panel).toBe("none");
        run.press(Key.Slash);
        const [field] = run.shownWith(UiTextField);
        expect(run.component(field, UiTextField).text).toBe("");
    });

    test("text that gets another font breaks its lines again", async () => {
        const reader = await runReader("pixels", WIDE), {shown, world} = reader, before = shown.article;
        world.resources.getOrCreate(UiLayoutHooks).text = {...uiTextMetricsOf(world)};
        reader.run.runTicks(TICKS_TO_DRAW_AGAIN);
        expect(reader.shown.article).not.toBe(before);
        expect(reader.shown.entry).toBe(shown.entry);
    }, RUN_TIMEOUT_MS);

    test("an idle page draws no frames", async () => {
        const run = await runExampleOnPixels(".", {widthPx: 1280, heightPx: 720});
        run.runTicks(IDLE_TICKS);
        const before = run.presenter.frameCount;
        run.runTicks(IDLE_TICKS);
        expect(run.presenter.frameCount).toBe(before);
    });

    test("another window size keeps the text at the top of the page", async () => {
        const run = await runExampleOnPixels(".", {widthPx: 1600, heightPx: 900});
        const reading = new ReaderRun(run);
        reading.press(Key.PageDown);
        reading.press(Key.PageDown);
        const before = reading.reader.readPosition!()!;
        run.presenter.resize(500, 900);
        run.runTicks(IDLE_TICKS);
        expect(reading.shown.layout.kind).toBe("phone");
        expect(reading.reader.readPosition!()!.block).toBe(before.block);
    });

    test("another window size keeps the text in its place when two ticks run in one frame", async () => {
        const run = await runExampleOnPixels(".", {widthPx: 1300, heightPx: 760});
        const reading = new ReaderRun(run);
        reading.press(Key.PageDown);
        reading.press(Key.PageDown);
        const before = reading.reader.readPosition!()!;
        run.presenter.resize(1600, 900);
        run.runTicks(1);
        run.world.stepSimulation();
        run.runTicks(IDLE_TICKS);
        expect(reading.reader.readPosition!()!.block).toBe(before.block);
    });

    test("a finger scrolls the text and does not press what is under it", async () => {
        const run = await runReader("pixels", PHONE);
        const [link] = linksOf(run), {x, y} = run.middleOf(link);
        const at = (upUnits: number) => ({x, y: y - upUnits, pointerKind: PointerKind.Touch, button: 0, ctrl: false, alt: false, shift: false, meta: false});
        run.run.input.enqueue({type: "pointerDown", ...at(0)});
        for (let step = 1; step <= 6; step++) {
            run.run.runTicks(1);
            run.run.input.enqueue({type: "pointerMove", ...at(step)});
        }
        run.run.runTicks(1);
        const lifted = scrolled(run);
        expect(lifted).toBeGreaterThan(3);
        run.run.input.enqueue({type: "pointerUp", ...at(6)});
        run.run.runTicks(IDLE_TICKS);
        expect(scrolled(run)).toBeGreaterThan(lifted);
        expect(run.reader.notice).toBe("");
    });

    test("an outside link shows its address where no browser page answers", async () => {
        const run = await runReader("pixels", PHONE);
        run.click(linksOf(run)[0], PointerKind.Touch);
        expect(run.reader.notice).toBe("https://bun.sh");
        const {noticeText} = run.component(run.shownWith(ReaderShell)[0], ReaderShell);
        expect(run.component(noticeText, UiText).text).toBe("https://bun.sh");
    });

    test("a page that takes long to fetch says that it is loading", async () => {
        const files = {list: () => [], ensureLoaded: () => new Promise<void>(() => undefined), loadFetchingAsNeeded: <T>(load: () => T) => Promise.resolve(load())};
        const run = await runReader("cells", {...WIDE, prepare: world => void world.resources.insert(new AssetFiles(files))});
        const {noticeText} = run.component(run.shownWith(ReaderShell)[0], ReaderShell);
        expect(run.component(noticeText, UiText).text).toBe("");
        run.run.runTicks(TICKS_OF_A_SLOW_FETCH);
        expect(run.component(noticeText, UiText).text).toBe("Loading the page");
    });

    test("a page that can't be fetched says so, and Try again fetches it", async () => {
        let isOffline = true;
        const files = {
            list: () => [],
            ensureLoaded: () => isOffline ? Promise.reject(new Error("no connection")) : Promise.resolve(),
            loadFetchingAsNeeded: <T>(load: () => T) => Promise.resolve(load()),
        };
        const run = await runReader("cells", {...WIDE, prepare: world => void world.resources.insert(new AssetFiles(files))});
        await Promise.resolve();
        run.run.runTicks(IDLE_TICKS);
        expect(run.shown.page).toBeUndefined();
        isOffline = false;
        run.click(run.shownWith(ReaderButton).find(entity => run.component(entity, ReaderButton).action === ReaderAction.TryAgain)!);
        await Promise.resolve();
        run.run.runTicks(IDLE_TICKS);
        expect(run.address).toBe(firstPage.address);
    });
});

describe("the reader's data", () => {
    test("the reader ships the pictures that stand for themselves and links to the repository", () => {
        const {fields} = JSON.parse(readFileSync(`${__dirname}/../../docs/assets/reader.asset.json`, "utf8")) as {fields: {repositoryUrl: string, pictures: {path: string}[]}};
        const used = pages.flatMap(page => page.blocks.flatMap((block, index) => block.kind === "image" && !standsForExample(page.blocks[index - 1]) ? [block.path.replace(/^(?:\.\.\/)+/, "")] : []));
        expect([...new Set(fields.pictures.map(picture => picture.path))].sort()).toEqual([...new Set(used)].sort());
        const {repository} = JSON.parse(readFileSync(`${__dirname}/../../package.json`, "utf8")) as {repository: string};
        expect(fields.repositoryUrl).toBe(repository);
    });
});
