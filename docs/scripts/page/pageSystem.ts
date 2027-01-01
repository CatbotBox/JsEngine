import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {destroyWithDescendants, Parent} from "@jsengine/engine/translation";
import {UiInteractable, UiLayout, UiOffset, UiScroll, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import {provideDrawers} from "../live/drawings";
import {liveWorldsOf} from "../live/liveWorlds";
import {stripRowsOf} from "../live/strip";
import {valueTypedByTouch} from "../live/typingByTouch";
import {deviceGridOf} from "../look/deviceGrid";
import {pictureFinderOf} from "../look/pictures";
import {paletteOf, readerLookOf} from "../look/readerLook";
import {fontWidthsOf} from "../look/textWidth";
import {fixedSize, uiNodesOf} from "../look/uiNodes";
import type {HistoryEntry} from "../navigation/readerHistory";
import {readerOf} from "../shell/reader";
import type {Reader, ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {sameSize, shellLayoutOf} from "../shell/shellLayout";
import type {ShellLayout, ShellSize} from "../shell/shellLayout";
import {shellSizeOf} from "../shell/shellSize";
import {isPageFailure, pageTextsOf} from "../text/pageTexts";
import type {PageFailure, ReaderPage} from "../text/pageTexts";
import {DocsReader} from "../../generated/resources";
import type {DocsPalette} from "../../generated/resources";
import {addPageEnd} from "./pageEnd";
import {addPageProblem} from "./pageProblem";
import {pageFormOf, widestAreaOf} from "./pageForm";
import {PageBuilder} from "./pageBuilder";
import type {BuiltPage} from "./pageBuilder";
import {isLaidOut, positionIn, rowsOfEntry, scrollTo} from "./pagePosition";
import {ReaderScrollSystem} from "./scrollSystem";

const OUT_OF_SIGHT_COLUMNS = 10000;
const IN_PLACE = 0;
const NO_ROWS = 0;
const NOTHING_BUILT: BuiltPage = {blocks: [], worlds: [], texts: [], keys: new Map()};
const END_GAPS = 4;
const PHONE_SCROLLBAR = "never";
const WIDE_SCROLLBAR = "auto";

interface Drawing {
    readonly shown: ShownPage;
    readonly palette: Readonly<DocsPalette>;
    readonly textMetrics: UiTextMetrics;
    readonly textVersion: number | undefined;
    readonly content: ReaderPage | PageFailure;
}

export class ReaderPageSystem extends ReaderSystem {
    private _drawn: Drawing | undefined;
    private _next: Drawing | undefined;
    private _replaced: readonly Entity[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderScrollSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world), {shell} = this;
        provideDrawers(this.world);
        reader.readPosition = () => this._drawn === undefined ? undefined : positionIn(this.world, this._drawn.shown);
        this.destroyReplaced();
        if (this._next !== undefined) {
            if (!isLaidOut(this.world, this._next.shown.article)) return;
            this.swapIn(reader, this._next);
        }
        const size = shellSizeOf(this.world, shell), entry = reader.history.current;
        const content = pageTextsOf(this.world).pageOrPending(entry.place.address);
        if (size === undefined || content === undefined) return;
        const drawn = this._drawn;
        if (drawn !== undefined && this.isUpToDate(drawn, content, this.sizeWhileTyping(drawn.shown, size))) {
            if (drawn.shown.entry !== entry) this.moveWithin(reader, drawn, entry);
            return;
        }
        if (drawn !== undefined && drawn.shown.entry === entry) entry.position = positionIn(this.world, drawn.shown);
        this._next = this.draw(shell.page, entry, content, size);
    }

    private destroyReplaced(): void {
        for (const entity of this._replaced) destroyWithDescendants(this.world, this.entityManager, entity);
        this._replaced = [];
    }

    private isUpToDate({content, palette, textMetrics, textVersion, shown}: Drawing, wanted: ReaderPage | PageFailure, size: ShellSize): boolean {
        const metrics = uiTextMetricsOf(this.world);
        return content === wanted && palette === paletteOf(this.world) && textMetrics === metrics && textVersion === metrics.version && sameSize(shown.layout.size, size)
            && shown.layout.sideMenu === readerLookOf(this.world).sideMenu;
    }

    private sizeWhileTyping(shown: ShownPage, size: ShellSize): ShellSize {
        const {size: before} = shown.layout;
        return size.columns === before.columns && valueTypedByTouch(this.world, shown) !== undefined ? before : size;
    }

    private moveWithin(reader: Reader, drawn: Drawing, entry: HistoryEntry): void {
        const shown = {...drawn.shown, entry};
        this._drawn = {...drawn, shown};
        reader.shown = shown;
        scrollTo(this.world, shown.scroller, rowsOfEntry(this.world, shown, entry));
    }

    private swapIn(reader: Reader, next: Drawing): void {
        const {shown} = next, {entityManager} = this, previous = this._drawn;
        this._next = undefined;
        this._drawn = next;
        reader.shown = shown;
        scrollTo(this.world, shown.scroller, rowsOfEntry(this.world, shown, shown.entry));
        for (const entity of [shown.scroller, shown.controls]) entityManager.getComponent<UiOffset>(entity, UiOffset)!.x = IN_PLACE;
        if (previous === undefined) return;
        this._replaced = [previous.shown.scroller, previous.shown.controls];
        for (const entity of this._replaced) entityManager.getComponent<UiOffset>(entity, UiOffset)!.x = OUT_OF_SIGHT_COLUMNS;
    }

    private draw(parent: Entity, entry: HistoryEntry, content: ReaderPage | PageFailure, size: ShellSize): Drawing {
        const {world} = this, palette = paletteOf(world), nodes = uiNodesOf(world), {metrics} = nodes, widths = fontWidthsOf(world), textMetrics = uiTextMetricsOf(world);
        const page = isPageFailure(content) ? undefined : content, layout = shellLayoutOf(size, metrics, readerLookOf(world).sideMenu), {text, opening} = layout, isByTouch = layout.kind !== "wide";
        const live = page === undefined ? undefined : liveWorldsOf(world).pageFor(page), ofPage = live?.worlds.find(({belongsToPage}) => belongsToPage);
        const widest = widestAreaOf(layout, page?.blocks ?? [], metrics), form = ofPage === undefined ? "box" : pageFormOf(layout, widest);
        const scroller = this.createScroller(parent, layout, form === "strip" ? stripRowsOf(ofPage!) : NO_ROWS);
        const controls = nodes.name(nodes.layer(parent, "page controls", {columns: layout.page.width, rows: layout.page.height}, {x: OUT_OF_SIGHT_COLUMNS, y: 0}, [new UiLayout()]), "page controls");
        const article = nodes.name(nodes.column(scroller, layout.page.width, {paddingTop: metrics.topRows, paddingBottom: metrics.topRows + metrics.blockGapRows * END_GAPS}), "article");
        const built = page === undefined || live === undefined ? NOTHING_BUILT : new PageBuilder({
            world, nodes, widths, palette, page,
            live, form, widest,
            repositoryUrl: world.resources.get(DocsReader).repositoryUrl,
            pictureAt: pictureFinderOf(world),
            isByTouch,
            view: {columns: layout.page.width, rows: layout.page.height},
            room: {text, opening, grid: deviceGridOf(world), isByTouch, hasDirections: layout.kind === "phone"},
        }).build(article, controls);
        if (page === undefined) addPageProblem({nodes, widths, palette, text}, article, (content as PageFailure).problem);
        else addPageEnd({nodes, widths, palette, text, texts: pageTextsOf(world), hasPlainPages: readerOf(world).hasPlainPages}, article, page);
        const ring = nodes.drawing(article, "focus ring");
        return {content, palette, textMetrics, textVersion: textMetrics.version, shown: {page, entry, layout, widest, scroller, article, controls, ring, built}};
    }

    private createScroller(parent: Entity, {kind, page: {width, height}}: ShellLayout, rowsBelow: number): Entity {
        return this.entityManager.createEntity("scroller", [
            new Parent(parent),
            Object.assign(new UiLayout(), {direction: "column"}),
            Object.assign(new UiScroll(), {scrollbar: kind === "phone" ? PHONE_SCROLLBAR : WIDE_SCROLLBAR}),
            Object.assign(new UiInteractable(), {click: false, wheel: true}),
            Object.assign(new UiOffset(), {x: OUT_OF_SIGHT_COLUMNS}),
            fixedSize(width, height - rowsBelow),
        ]);
    }
}
