import {System, Unchanged} from "../core";
import {ComponentLookup} from "../core/entityArchetype";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {TextColor} from "../rendering/textColor";
import {UiBox} from "./uiBox";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {copyListStyle, sameListStyle, UiListStyle} from "./uiListStyle";
import type {UiListRowColorKey} from "./uiListStyle";
import {resolvedColor} from "./uiStyleOverrides";
import {UI_LIST_LOOK_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const DERIVED_COMPONENTS = [UiBox, UiText];
const TEXT_ROW_COMPONENTS = {read: {row: UiListRow}, write: {box: UiBox, text: UiText}};
const BOX_ROW_COMPONENTS = {read: {row: UiListRow}, write: {box: UiBox}};
const LIST_COMPONENTS = {read: {list: UiList}};
const EVERY_ROW = {includeDisabled: INCLUDE_DISABLED};

export class UiListLookSystem extends System {
    private readonly _textRows = this.createEntityQuery([UiListRow, UiBox, UiText]);
    private readonly _boxRows = this.createEntityQuery([UiListRow, UiBox], [UiText]);
    private readonly _lists = this.createEntityQuery([UiList]);
    private readonly _listLookup = new ComponentLookup(this, UiList);
    private readonly _appliedTheme = new UiListStyle();
    private readonly _changedLists = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private readonly _changedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, filterBlackList: DERIVED_COMPONENTS, structuralFilter: "additions" as const};
    private _appliedThemeSource: Readonly<UiTheme> | undefined;
    private _style: Readonly<UiListStyle> = this._appliedTheme;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_LIST_LOOK_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._textRows);
        this.requireAnyForUpdate(this._boxRows);
    }

    onUpdate() {
        const theme = this.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
        const themeChanged = theme !== this._appliedThemeSource || !sameListStyle(theme.list, this._appliedTheme);
        if (themeChanged) {
            this._appliedThemeSource = theme;
            copyListStyle(this._appliedTheme, theme.list);
        }
        this._style = theme.list;
        this._changedLists.filterLastUpdated = this.lastUpdateStamp;
        this._changedRows.filterLastUpdated = this.lastUpdateStamp;
        const restylesAll = themeChanged || this._lists.stream(LIST_COMPONENTS, this._changedLists).hasAny();
        const filter = restylesAll ? EVERY_ROW : this._changedRows;
        this._textRows.stream(TEXT_ROW_COMPONENTS, filter).consume(({row, box, text}) => {
            const boxChanged = this.paintBox(row, box);
            const foreground = this.foreground(row);
            if (text.foreground === foreground) return boxChanged ? undefined : Unchanged;
            text.foreground = foreground;
            return undefined;
        });
        this._boxRows.stream(BOX_ROW_COMPONENTS, filter).consume(({row, box}) => this.paintBox(row, box) ? undefined : Unchanged);
    }

    private paintBox(row: Readonly<UiListRow>, box: UiBox): boolean {
        const background = this.background(row);
        const hovered = row.selected ? background : this.color(row, "hoveredRowBackground");
        if (box.background === background && box.hoveredBackground === hovered) return false;
        box.background = background;
        box.hoveredBackground = hovered;
        return true;
    }

    private background(row: Readonly<UiListRow>): TextColor {
        if (row.selected) return this.color(row, row.listFocused ? "focusedSelectedRowBackground" : "selectedRowBackground");
        return this.color(row, row.cursor && row.listFocused ? "cursorRowBackground" : "rowBackground");
    }

    private foreground(row: Readonly<UiListRow>): TextColor {
        if (row.cursor && row.listFocused) {
            const cursor = this.color(row, "cursorRowForeground");
            if (!TextColor.isDefault(cursor)) return cursor;
        }
        if (row.selected) return this.color(row, row.listFocused ? "focusedSelectedRowForeground" : "selectedRowForeground");
        return this.color(row, "rowForeground");
    }

    private color(row: Readonly<UiListRow>, key: UiListRowColorKey): TextColor {
        const list = this._listLookup.tryGetComponent(row.list, READ_ONLY);
        return resolvedColor(list === undefined ? TextColor.DEFAULT : list[key], this._style[key]);
    }
}
