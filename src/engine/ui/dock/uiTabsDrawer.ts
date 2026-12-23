import {EntityQuery} from "../../core";
import type {Entity} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {codeUnitLength} from "../text/codePoints";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import {clipToContent, clipToNode, UiNodeArea} from "../node/uiContentClip";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {NO_UI_STATE, UI_STATE_HOVERED} from "../node/uiState";
import {UiTabs} from "./uiTabs";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./uiTabsPart";
import {builtInUiTabsTheme, tabsThemeOf} from "./uiTabsTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiTabsTheme} from "./uiTabsTheme";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const STRIP_AXIS = "row";
const NO_SEPARATORS: readonly number[] = [];
const NO_COLUMNS = 0;
const FIRST_SEPARATED_TITLE = 1;
const PART_COMPONENTS = {part: UiTabsPart};
const GATHERED_PARTS = {read: {part: UiTabsPart, rect: UiRect}};
const TABS_COMPONENTS = {tabs: UiTabs};

interface DrawnTitle {
    readonly active: boolean;
    readonly closable: boolean;
    readonly area: UiNodeArea;
}

function addGlyphs(list: UiDrawList, glyphs: string, metrics: UiTextMetrics): void {
    for (let i = 0; i < glyphs.length;) {
        const codePoint = glyphs.codePointAt(i)!;
        list.addGlyph(codePoint, metrics.advanceOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}

export class UiTabsDrawer implements UiContentDrawer {
    private readonly _parts: EntityQuery<[typeof UiTabsPart]>;
    private readonly _tabs: EntityQuery<[typeof UiTabs]>;
    private readonly _tabsLookup: ComponentLookup<UiTabs>;
    private readonly _themeWatch = new UiThemeWatch(builtInUiTabsTheme());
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
        const underlines = !TextColor.isDefault(theme.activeUnderlineColor);
        this._parts.stream(GATHERED_PARTS, {includeEntity: true}).consume(({entity, part, rect}) => {
            const node = index.indexOf(entity);
            const tabs = this._tabsLookup.tryGetComponent(part.tabs, READ_ONLY);
            if (node === NOT_IN_TREE || tabs === undefined) return;
            if (part.role === UI_TABS_PART_ROLES.title) {
                if (tabs.closable || underlines) this._titles.set(node, {active: part.index === tabs.active, closable: tabs.closable, area: new UiNodeArea().copyFrom(rect)});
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
        if (title === undefined) {
            this.emitSeparators(list, this._separators.get(node) ?? NO_SEPARATORS, content);
            return;
        }
        if (title.active && !TextColor.isDefault(this._theme.activeUnderlineColor)) this.emitUnderline(list, title.area, content);
        if (title.closable) this.emitClose(list, title, stateBits, content);
    }

    private emitUnderline(list: UiDrawList, area: UiNodeArea, content: UiContentBox): void {
        const rows = Math.min(area.height, this._theme.activeUnderlineRows);
        clipToNode(list, area);
        list.fillRect(area.x, area.y + area.height - rows, area.width, rows, this._theme.activeUnderlineColor);
        clipToContent(list, area, content);
    }

    private emitClose(list: UiDrawList, title: DrawnTitle, stateBits: number, content: UiContentBox): void {
        if (!title.active && (stateBits & UI_STATE_HOVERED) === NO_UI_STATE) return;
        const theme = this._theme, metrics = list.textMetrics;
        list.beginProseText(content.left + content.width - lineWidthUnits(theme.closeGlyph, metrics), content.top, theme.closeColor);
        addGlyphs(list, theme.closeGlyph, metrics);
    }

    private emitSeparators(list: UiDrawList, separators: readonly number[], content: UiContentBox): void {
        const theme = this._theme;
        const columns = lineWidthUnits(theme.separatorGlyph, COLUMN_METRICS);
        const right = content.left + content.width;
        for (const x of separators) {
            if (x < content.left || x + columns > right) continue;
            list.beginText(x, content.top, theme.separatorColor);
            addGlyphs(list, theme.separatorGlyph, COLUMN_METRICS);
        }
    }

    private theme(): Readonly<UiTabsTheme> {
        return tabsThemeOf(this._source.world);
    }
}
