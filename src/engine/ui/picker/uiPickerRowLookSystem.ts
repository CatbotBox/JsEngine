import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import type {TextColor} from "../../rendering/textColor";
import {UiList} from "../list/uiList";
import {UiListLookSystem} from "../list/uiListLookSystem";
import {UiListRow} from "../list/uiListRow";
import {listThemeOf} from "../list/uiListTheme";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {resolvedColor} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {UiPicker} from "./uiPicker";
import {UiPickerList} from "./uiPickerList";
import {UiPickerRowSystem} from "./uiPickerRowSystem";
import {pickerThemeOf} from "./uiPickerTheme";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const ROW_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const EVERY_ROW = {includeDisabled: INCLUDE_DISABLED};

export class UiPickerRowLookSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _lists = this.createEntityQuery([UiPickerList]);
    private readonly _pickerLists = new ComponentLookup(this, UiPickerList);
    private readonly _pickers = new ComponentLookup(this, UiPicker);
    private readonly _uiLists = new ComponentLookup(this, UiList);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiListLookSystem, UiPickerRowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate() {
        const disabledForeground = pickerThemeOf(this.world).disabledForeground;
        const rowForeground = listThemeOf(this.world).rowForeground;
        this._rows.stream(ROW_COMPONENTS, EVERY_ROW).consume(({row, text}) => {
            const pickerList = this._pickerLists.tryGetComponent(row.list, READ_ONLY);
            if (pickerList === undefined || row.selected) return Unchanged;
            const item = this._pickers.tryGetComponent(pickerList.picker, READ_ONLY)?.items[pickerList.filtered[row.index]];
            const plain = (): TextColor => resolvedColor(this._uiLists.tryGetComponent(row.list, READ_ONLY)?.rowForeground ?? rowForeground, rowForeground);
            const foreground = item?.disabled === true ? disabledForeground : text.foreground === disabledForeground ? plain() : text.foreground;
            if (text.foreground === foreground) return Unchanged;
            text.foreground = foreground;
            return undefined;
        });
    }
}
