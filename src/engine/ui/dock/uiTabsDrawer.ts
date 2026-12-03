import {EntityQuery} from "../../core";
import type {Entity} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf, lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {NO_UI_STATE, UI_STATE_HOVERED} from "../node/uiState";
import {UiTabs} from "./uiTabs";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./uiTabsPart";
import {builtInUiTabsTheme, UiTabsTheme, UiTabsThemeWatch} from "./uiTabsTheme";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const STRIP_AXIS = "row";
const NO_SEPARATORS: readonly number[] = [];
const NO_COLUMNS = 0;
const FIRST_SEPARATED_TITLE = 1;
const PART_COMPONENTS = {part: UiTabsPart};
const TABS_COMPONENTS = {tabs: UiTabs};

interface DrawnTitle {
    readonly active: boolean;
}

function addGlyphs(list: UiDrawList, glyphs: string): void {
    for (let i = 0; i < glyphs.length;) {
        const codePoint = glyphs.codePointAt(i)!;
        list.addGlyph(codePoint, glyphColumnsOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}

export class UiTabsDrawer implements UiContentDrawer {
    private readonly _parts: EntityQuery<[typeof UiTabsPart]>;
    private readonly _tabs: EntityQuery<[typeof UiTabs]>;
    private readonly _tabsLookup: ComponentLookup<UiTabs>;
    private readonly _themeWatch = new UiTabsThemeWatch();
    private readonly _changed = {filterLastUpdated: 0, includeDisabled: INCLUDE_DISABLED};
    private readonly _titles = new Map<number, DrawnTitle>();
    private readonly _separators = new Map<number, readonly number[]>();
    private readonly _children: Entity[] = [];
    private _theme: Readonly<UiTabsTheme> = builtInUiTabsTheme();

    public constructor(private readonly _source: WorldSource) {
        this._parts = new EntityQuery(_source, [UiTabsPart]);
        this._tabs = new EntityQuery(_source, [UiTabs]);
        this._tabsLookup = new ComponentLookup(_source, UiTabs);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(this.theme())) return true;
        this._changed.filterLastUpdated = stamp;
        return this._parts.stream({read: PART_COMPONENTS}, this._changed).hasAny() || this._tabs.stream({read: TABS_COMPONENTS}, this._changed).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this._theme = this.theme();
        this._themeWatch.record(theme);
        this._titles.clear();
        this._separators.clear();
        const entityManager = this._source.world.entityManager;
        const separatorColumns = lineWidthUnits(theme.separatorGlyph, COLUMN_METRICS);
        this._parts.stream({read: PART_COMPONENTS}, {includeEntity: true}).consume(({entity, part}) => {
            const node = index.indexOf(entity);
            const tabs = this._tabsLookup.tryGetComponent(part.tabs, READ_ONLY);
            if (node === NOT_IN_TREE || tabs === undefined) return;
            if (part.role === UI_TABS_PART_ROLES.title) {
                if (tabs.closable) this._titles.set(node, {active: part.index === tabs.active});
                return;
            }
            const spans = childSpansAlong(entityManager, inFlowChildrenOf(entityManager, index, node, this._children), STRIP_AXIS);
            if (spans.length > FIRST_SEPARATED_TITLE && separatorColumns > NO_COLUMNS) this._separators.set(node, spans.slice(FIRST_SEPARATED_TITLE).map(span => span.start - separatorColumns));
        });
    }

    public hasContent(node: number): boolean {
        return this._titles.has(node) || this._separators.has(node);
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const title = this._titles.get(node);
        if (title !== undefined) {
            this.emitClose(list, title, stateBits, content);
            return;
        }
        this.emitSeparators(list, this._separators.get(node) ?? NO_SEPARATORS, content);
    }

    private emitClose(list: UiDrawList, title: DrawnTitle, stateBits: number, content: UiContentBox): void {
        if (!title.active && (stateBits & UI_STATE_HOVERED) === NO_UI_STATE) return;
        const theme = this._theme;
        list.beginText(content.left + content.width - lineWidthUnits(theme.closeGlyph, COLUMN_METRICS), content.top, theme.closeColor);
        addGlyphs(list, theme.closeGlyph);
    }

    private emitSeparators(list: UiDrawList, separators: readonly number[], content: UiContentBox): void {
        const theme = this._theme;
        const columns = lineWidthUnits(theme.separatorGlyph, COLUMN_METRICS);
        const right = content.left + content.width;
        for (const x of separators) {
            if (x < content.left || x + columns > right) continue;
            list.beginText(x, content.top, theme.separatorColor);
            addGlyphs(list, theme.separatorGlyph);
        }
    }

    private theme(): Readonly<UiTabsTheme> {
        return this._source.world.resources.tryGet(UiTabsTheme) ?? builtInUiTabsTheme();
    }
}
