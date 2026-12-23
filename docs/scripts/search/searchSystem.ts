import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, Key} from "@jsengine/engine/input";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {scrollIntoView, UiBox, UiEvents, UiInteractable, UiRect, UiScroll, UiText, UiTextField} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {paletteOf} from "../look/readerLook";
import {UiNodes} from "../look/uiNodes";
import {ReaderMenuSystem} from "../menu/menuSystem";
import {NO_HEADING} from "../navigation/readerHistory";
import {PageLink} from "../shell/components";
import {readerOf} from "../shell/reader";
import type {Reader} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {placeAt, setShown} from "../shell/shellSize";
import {isPageFailure, pageTextsOf} from "../text/pageTexts";
import {PageSearch} from "../text/pageSearch";
import type {SearchResult} from "../text/pageSearch";
import {searchEntriesOf} from "../text/searchEntries";

const LOADING = "Loading pages";
const NOTHING_FOUND = "Nothing found";
const SIDE_COLUMNS = 2;
const SIDES = 2;
const SCROLLBAR_COLUMNS = 1;
const FIRST_RESULT = 0;
const BOTTOM_ROWS = 1;
const HEADING_SEPARATOR = "  ";

export class ReaderSearchSystem extends ReaderSystem {
    private _search: PageSearch | undefined;
    private _query = "";
    private _results: readonly SearchResult[] = [];
    private _rows: Entity[] = [];
    private _selected = FIRST_RESULT;
    private _columns = 0;
    private _isStale = true;
    private _wasOpen = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderMenuSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world), isOpen = reader.panel === "search" && reader.shown !== undefined;
        if (!isOpen) {
            this._wasOpen = false;
            return;
        }
        if (!this._wasOpen) this.reopen();
        this._wasOpen = true;
        this._search ??= this.loadedSearch();
        this.readQuery(reader.shown!.layout.search.width);
        this.takeKeys(reader);
        if (this._isStale) this.drawResults();
        this.fitPanel(reader);
    }

    private reopen(): void {
        const field = this.entityManager.getComponent<UiTextField>(this.shell.searchField, UiTextField)!;
        if (field.text !== "") field.text = "";
        this._isStale = true;
    }

    private loadedSearch(): PageSearch | undefined {
        const texts = pageTextsOf(this.world), states = texts.pages.map(({address}) => texts.pageOrPending(address));
        if (states.includes(undefined)) return undefined;
        this._isStale = true;
        return new PageSearch(states.flatMap(state => state === undefined || isPageFailure(state) ? [] : searchEntriesOf(state)));
    }

    private readQuery(columns: number): void {
        const {text} = this.entityManager.getComponent<UiTextField>(this.shell.searchField, UiTextField)!;
        if (text === this._query && columns === this._columns && !this._isStale) return;
        this._query = text;
        this._columns = columns;
        this._results = this._search?.resultsFor(text) ?? [];
        this._selected = FIRST_RESULT;
        this._isStale = true;
    }

    private takeKeys(reader: Reader): void {
        for (const event of this.world.resources.get(Input).events) {
            if (event.type !== "keyDown") continue;
            if (event.key === Key.Down) this.select(this._selected + 1);
            else if (event.key === Key.Up) this.select(this._selected - 1);
        }
        const chosen = this._results[this._selected];
        if (chosen !== undefined && this.world.resources.get(UiEvents).submitted(this.shell.searchField)) reader.open({address: chosen.entry.address, heading: chosen.entry.id});
    }

    private select(index: number): void {
        if (this._results[index] === undefined || this._isStale) return;
        this._selected = index;
        this.markSelected();
        scrollIntoView(this.world, this._rows[index]);
    }

    private markSelected(): void {
        this._rows.forEach((row, index) => {
            const ink = this.entityManager.getComponent<Ink>(row, Ink)!, fill = index === this._selected ? "line" : "";
            if (ink.fill !== fill) ink.fill = fill;
        });
    }

    private drawResults(): void {
        const {world, shell} = this;
        for (const row of this._rows) destroyWithDescendants(world, this.entityManager, row);
        this._rows = this._results.map(result => this.drawResult(result));
        this._isStale = false;
        this.entityManager.getComponent<UiScroll>(shell.searchResults, UiScroll)!.scrollY = 0;
        const status = this._search === undefined ? LOADING : this._query.trim() !== "" && this._results.length === 0 ? NOTHING_FOUND : "";
        this.entityManager.getComponent<UiText>(shell.searchStatus, UiText)!.text = status;
        setShown(world, shell.searchStatus, status !== "");
        this.markSelected();
    }

    private drawResult({entry, excerpt}: SearchResult): Entity {
        const metrics = readerMetricsOf(this.world), palette = paletteOf(this.world), nodes = new UiNodes(this.entityManager, metrics, drawsShapes(this.world));
        const columns = this._columns - SIDES * metrics.edgeColumns, inner = columns - SIDES * SIDE_COLUMNS - SCROLLBAR_COLUMNS;
        const row = nodes.column(this.shell.searchResults, columns, {
            paddingLeft: SIDE_COLUMNS, paddingRight: SIDE_COLUMNS, paddingTop: metrics.codePaddingRows, paddingBottom: metrics.codePaddingRows,
        }, [new UiInteractable(), new UiBox(), Ink.of({activeFill: "hovered"}), PageLink.to(entry.address, entry.id)]);
        nodes.name(row, "search result");
        const title = entry.heading === NO_HEADING
            ? [{text: entry.title, foreground: palette.link}]
            : [{text: entry.heading, foreground: palette.link}, {text: HEADING_SEPARATOR + entry.title, foreground: palette.quiet}];
        nodes.richText(row, title, inner);
        nodes.richText(row, excerpt.map(({text, matches}) => ({text, foreground: matches ? palette.accent : palette.quiet})), inner, metrics.smallScale);
        return row;
    }

    private fitPanel(reader: Reader): void {
        const {entityManager, shell} = this, {search, size} = reader.shown!.layout;
        const panel = entityManager.getComponent<UiRect>(shell.search, UiRect)!, results = entityManager.getComponent<UiRect>(shell.searchResults, UiRect)!;
        const {contentHeight} = entityManager.getComponent<UiScroll>(shell.searchResults, UiScroll)!;
        const wanted = results.y - panel.y + contentHeight + BOTTOM_ROWS + readerMetricsOf(this.world).edgeRows;
        const height = search.height === size.rows || panel.height === 0 ? search.height : Math.min(search.height, wanted);
        placeAt(this.world, shell.search, {...search, height});
    }
}
