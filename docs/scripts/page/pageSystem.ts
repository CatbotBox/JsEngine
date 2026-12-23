import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {destroyWithDescendants, Parent} from "@jsengine/engine/translation";
import {UiInteractable, UiLayout, UiOffset, UiScroll, uiTextMetricsOf} from "@jsengine/engine/ui";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {paletteOf} from "../look/readerLook";
import {textWidthOf} from "../look/textWidth";
import {fixedSize, UiNodes} from "../look/uiNodes";
import type {HistoryEntry} from "../navigation/readerHistory";
import {readerOf} from "../shell/reader";
import type {Reader, ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {sameSize, shellLayoutOf} from "../shell/shellLayout";
import type {ShellLayout, ShellSize} from "../shell/shellLayout";
import {shellSizeOf} from "../shell/shellSize";
import {controlLabel} from "../stage/exampleControl";
import {pictureFinderOf} from "../stage/pictures";
import {stageMeasuresOf, stageRoomOf} from "../stage/stageMeasures";
import {isPageFailure, pageTextsOf} from "../text/pageTexts";
import type {PageFailure, ReaderPage} from "../text/pageTexts";
import {DocsReader} from "../../generated/config";
import type {DocsPalette} from "../../generated/config";
import {addPageEnd} from "./pageEnd";
import {addPageProblem} from "./pageProblem";
import {PageBuilder, showsExample} from "./pageBuilder";
import type {BuiltPage} from "./pageBuilder";
import {isLaidOut, positionIn, rowsOfEntry, scrollTo} from "./pagePosition";
import {ReaderScrollSystem} from "./scrollSystem";

const OUT_OF_SIGHT_COLUMNS = 10000;
const IN_PLACE = 0;
const NOTHING_BUILT: BuiltPage = {blocks: [], examples: []};
const END_GAPS = 4;
const PHONE_SCROLLBAR = "never";
const WIDE_SCROLLBAR = "auto";

interface Drawing {
    readonly shown: ShownPage;
    readonly palette: Readonly<DocsPalette>;
    readonly textVersion: number | undefined;
    readonly content: ReaderPage | PageFailure;
}

export class ReaderPageSystem extends ReaderSystem {
    private _drawn: Drawing | undefined;
    private _next: Drawing | undefined;
    private _replaced: Entity = NULL_ENTITY;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderScrollSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world), {shell} = this;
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
        if (drawn !== undefined && this.isUpToDate(drawn, content, size)) {
            if (drawn.shown.entry !== entry) this.moveWithin(reader, drawn, entry);
            return;
        }
        if (drawn !== undefined && drawn.shown.entry === entry) entry.position = positionIn(this.world, drawn.shown);
        this._next = this.draw(shell.page, entry, content, size);
    }

    private destroyReplaced(): void {
        if (this._replaced === NULL_ENTITY) return;
        destroyWithDescendants(this.world, this.entityManager, this._replaced);
        this._replaced = NULL_ENTITY;
    }

    private isUpToDate({content, palette, textVersion, shown}: Drawing, wanted: ReaderPage | PageFailure, size: ShellSize): boolean {
        return content === wanted && palette === paletteOf(this.world) && textVersion === uiTextMetricsOf(this.world).version && sameSize(shown.layout.size, size);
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
        entityManager.getComponent<UiOffset>(shown.scroller, UiOffset)!.x = IN_PLACE;
        if (previous === undefined) return;
        this._replaced = previous.shown.scroller;
        entityManager.getComponent<UiOffset>(previous.shown.scroller, UiOffset)!.x = OUT_OF_SIGHT_COLUMNS;
    }

    private draw(parent: Entity, entry: HistoryEntry, content: ReaderPage | PageFailure, size: ShellSize): Drawing {
        const {world} = this, metrics = readerMetricsOf(world), palette = paletteOf(world), textMetrics = uiTextMetricsOf(world);
        const page = isPageFailure(content) ? undefined : content;
        const layout = shellLayoutOf(size, metrics, page !== undefined && showsExample(page.blocks));
        const nodes = new UiNodes(this.entityManager, metrics, drawsShapes(world));
        const scroller = this.createScroller(parent, layout);
        const article = nodes.name(nodes.column(scroller, layout.text.left + layout.text.columns, {
            paddingLeft: layout.text.left, paddingTop: metrics.topRows, paddingBottom: metrics.topRows + metrics.blockGapRows * END_GAPS,
        }), "article");
        const {columns} = layout.text;
        const built = page === undefined ? NOTHING_BUILT : new PageBuilder(nodes, {
            page, palette, metrics,
            repositoryUrl: world.resources.get(DocsReader).repositoryUrl,
            showsExamplesInText: layout.stage === undefined,
            pictureAt: pictureFinderOf(world),
            advanceOf: codePoint => textMetrics.advanceOf(codePoint),
            exampleRows: ({fields}, picturePath) => stageMeasuresOf(stageRoomOf(layout, metrics, drawsShapes(world)), metrics, textWidthOf(world), {
                picture: pictureFinderOf(world)(picturePath), controlLabels: fields.map(({component, field}) => controlLabel(component, field)),
            }).rows,
        }).build(article, columns);
        if (page === undefined) addPageProblem(nodes, metrics, palette, article, (content as PageFailure).problem, columns);
        else addPageEnd({nodes, metrics, palette, texts: pageTextsOf(world)}, article, page, columns);
        return {content, palette, textVersion: textMetrics.version, shown: {page, entry, layout, scroller, article, built}};
    }

    private createScroller(parent: Entity, {kind, page: {width, height}}: ShellLayout): Entity {
        return this.entityManager.createEntity("scroller", [
            new Parent(parent),
            Object.assign(new UiLayout(), {direction: "column"}),
            Object.assign(new UiScroll(), {scrollbar: kind === "phone" ? PHONE_SCROLLBAR : WIDE_SCROLLBAR}),
            Object.assign(new UiInteractable(), {click: false, wheel: true}),
            Object.assign(new UiOffset(), {x: OUT_OF_SIGHT_COLUMNS}),
            fixedSize(width, height),
        ]);
    }
}
