import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiListLookSystem} from "../list/uiListLookSystem";
import {UiListRevealSystem} from "../list/uiListRevealSystem";
import {UiListRow} from "../list/uiListRow";
import {UiPicker} from "./uiPicker";
import {pickerItemRowText} from "./uiPickerItems";
import {UiPickerList} from "./uiPickerList";
import {builtInUiPickerTheme, pickerThemeOf} from "./uiPickerTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {UiText} from "../node/uiText";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const NO_ROW_TEXT = "";
const ROW_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const PICKER_LIST_COMPONENTS = {read: {pickerList: UiPickerList}};
const EVERY_ROW = {includeDisabled: INCLUDE_DISABLED};

export class UiPickerRowSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _lists = this.createEntityQuery([UiPickerList]);
    private readonly _pickerLists = new ComponentLookup(this, UiPickerList);
    private readonly _pickers = new ComponentLookup(this, UiPicker);
    private readonly _themeWatch = new UiThemeWatch(builtInUiPickerTheme());
    private readonly _changedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, filterBlackList: [UiText]};
    private readonly _changedLists = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiListRevealSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListLookSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate() {
        const theme = pickerThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        this._changedRows.filterLastUpdated = this.lastUpdateStamp;
        this._changedLists.filterLastUpdated = this.lastUpdateStamp;
        const relabelsAll = themeChanged || this._lists.stream(PICKER_LIST_COMPONENTS, this._changedLists).hasAny();
        this._rows.stream(ROW_COMPONENTS, relabelsAll ? EVERY_ROW : this._changedRows).consume(({row, text}) => {
            const pickerList = this._pickerLists.tryGetComponent(row.list, READ_ONLY);
            if (pickerList === undefined) return Unchanged;
            const item = pickerList.filtered[row.index];
            const picker = this._pickers.tryGetComponent(pickerList.picker, READ_ONLY);
            const label = item === undefined || picker === undefined || picker.items[item] === undefined ? NO_ROW_TEXT : pickerItemRowText(picker.items[item], theme);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}
