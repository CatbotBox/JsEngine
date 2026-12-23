import {EntityQuery} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {HALF} from "../../math/units";
import {codeUnitLength} from "../text/codePoints";
import {lineWidthUnits, wholeColumnsIn} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiMenu} from "./uiMenu";
import {laysOutShortcutsByRow, menuRowArrowUnits, menuSubmenuColumns} from "./uiMenuColumns";
import {isMenuItemEnabled, isMenuSeparator, UI_MENU_ITEM_KINDS} from "./uiMenuItem";
import {UiMenuRow} from "./uiMenuRow";
import {UiMenuState} from "./uiMenuState";
import {builtInUiMenuTheme, menuThemeOf} from "./uiMenuTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiMenuTheme} from "./uiMenuTheme";
import {UiRect} from "../node/uiRect";
import {isRowIndex} from "../list/uiRowIndex";
import {resolvedColor} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const NO_SHORTCUT = "";
const NO_COLUMNS = 0;
const NO_LINE_ROWS = 0;
const DRAWN_ROW_COMPONENTS = {row: UiMenuRow, text: UiText};
const DRAWN_MENU_COMPONENTS = {menu: UiMenu};

function addLine(list: UiDrawList, text: string, metrics: UiTextMetrics): void {
    for (let i = 0; i < text.length;) {
        const codePoint = text.codePointAt(i)!;
        list.addGlyph(codePoint, metrics.advanceOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}

export class UiMenuRowDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiMenuRow, typeof UiText]>;
    private readonly _menus: EntityQuery<[typeof UiMenu]>;
    private readonly _menuLookup: ComponentLookup<UiMenu>;
    private readonly _stateLookup: ComponentLookup<UiMenuState>;
    private readonly _themeWatch = new UiThemeWatch(builtInUiMenuTheme());
    private readonly _changed = {filterLastUpdated: 0, includeDisabled: INCLUDE_DISABLED};
    private readonly _drawn: boolean[] = [];
    private readonly _separators: boolean[] = [];
    private readonly _checks: boolean[] = [];
    private readonly _arrows: boolean[] = [];
    private readonly _shortcuts: string[] = [];
    private readonly _submenuColumns: number[] = [];
    private readonly _colors: TextColor[] = [];
    private readonly _shortcutColors: TextColor[] = [];
    private _theme: Readonly<UiMenuTheme> = builtInUiMenuTheme();

    public constructor(private readonly _source: WorldSource) {
        this._query = new EntityQuery(_source, [UiRect, UiMenuRow, UiText]);
        this._menus = new EntityQuery(_source, [UiMenu]);
        this._menuLookup = new ComponentLookup(_source, UiMenu);
        this._stateLookup = new ComponentLookup(_source, UiMenuState);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(this.theme())) return true;
        const changed = this._changed;
        changed.filterLastUpdated = stamp;
        return this._query.stream({read: DRAWN_ROW_COMPONENTS}, changed).hasAny() || this._menus.stream({read: DRAWN_MENU_COMPONENTS}, changed).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this._theme = this.theme();
        this._themeWatch.record(theme);
        const count = index.count;
        this._drawn.length = count;
        this._drawn.fill(false);
        this._separators.length = count;
        this._checks.length = count;
        this._arrows.length = count;
        this._shortcuts.length = count;
        this._submenuColumns.length = count;
        this._colors.length = count;
        this._shortcutColors.length = count;
        this._query.stream({read: DRAWN_ROW_COMPONENTS}, {includeEntity: true}).consume(({entity, row, text}) => {
            const node = index.indexOf(entity);
            const menu = this._menuLookup.tryGetComponent(row.menu, READ_ONLY);
            if (node === NOT_IN_TREE || menu === undefined || !isRowIndex(row.index, menu.items.length)) return;
            const item = menu.items[row.index];
            const highlighted = this._stateLookup.tryGetComponent(row.menu, READ_ONLY)?.highlighted === row.index;
            this._drawn[node] = true;
            this._separators[node] = isMenuSeparator(item);
            this._checks[node] = item.checked === true;
            this._arrows[node] = item.kind === UI_MENU_ITEM_KINDS.submenu;
            this._shortcuts[node] = item.shortcut ?? NO_SHORTCUT;
            this._submenuColumns[node] = laysOutShortcutsByRow(theme) ? menuRowArrowUnits(item, theme) : menuSubmenuColumns(menu.items, theme);
            this._colors[node] = text.foreground;
            const plain = isMenuItemEnabled(item) && !highlighted;
            this._shortcutColors[node] = plain ? resolvedColor(theme.shortcutForeground, text.foreground) : text.foreground;
        });
    }

    public hasContent(node: number): boolean {
        return this._drawn[node] === true;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const theme = this._theme;
        if (this._separators[node]) {
            this.emitSeparator(list, content, theme);
            return;
        }
        const right = content.left + content.width;
        if (this._checks[node]) {
            list.beginText(content.left, content.top, this._colors[node]);
            addLine(list, theme.checkGlyph, COLUMN_METRICS);
        }
        const shortcut = this._shortcuts[node];
        if (shortcut.length > 0) {
            list.beginProseText(right - this._submenuColumns[node] - lineWidthUnits(shortcut, list.textMetrics), content.top, this._shortcutColors[node]);
            addLine(list, shortcut, list.textMetrics);
        }
        if (this._arrows[node]) {
            list.beginText(right - lineWidthUnits(theme.submenuGlyph, COLUMN_METRICS), content.top, this._colors[node]);
            addLine(list, theme.submenuGlyph, COLUMN_METRICS);
        }
    }

    private emitSeparator(list: UiDrawList, content: UiContentBox, theme: Readonly<UiMenuTheme>): void {
        const glyphColumns = lineWidthUnits(theme.separatorGlyph, COLUMN_METRICS);
        if (glyphColumns === NO_COLUMNS) {
            if (theme.separatorLineRows > NO_LINE_ROWS) list.fillRect(content.left, content.top + (content.height - theme.separatorLineRows) * HALF, content.width, theme.separatorLineRows, theme.separatorColor);
            return;
        }
        const repeats = Math.floor(wholeColumnsIn(content.width) / glyphColumns);
        list.beginText(content.left, content.top, theme.separatorColor);
        for (let i = 0; i < repeats; i++) addLine(list, theme.separatorGlyph, COLUMN_METRICS);
    }

    private theme(): Readonly<UiMenuTheme> {
        return menuThemeOf(this._source.world);
    }
}
