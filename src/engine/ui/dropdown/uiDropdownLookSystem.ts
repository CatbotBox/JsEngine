import {NULL_ENTITY, System, Unchanged} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiBox} from "../node/uiBox";
import {UiDropdown} from "./uiDropdown";
import {dropdownTrailingUnits, fitsWidestDropdownOption, selectedDropdownLabel, widestDropdownLabelUnits} from "./uiDropdownIndicator";
import {optionBackground, optionForeground} from "./uiDropdownOptions";
import {applyDropdownPopupLook} from "./uiDropdownPopup";
import {UiDropdownState} from "./uiDropdownState";
import {builtInUiDropdownTheme, dropdownThemeOf} from "./uiDropdownTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiDropdownTheme} from "./uiDropdownTheme";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import {UiButtonSystem} from "../controls/uiButtonSystem";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const NO_RESERVED_COLUMNS = 0;
const LABEL_COMPONENTS = {read: {dropdown: UiDropdown}, optional: {size: UiSize}, write: {text: UiText}};

export class UiDropdownLookSystem extends System {
    private readonly _labels = this.createEntityQuery([UiDropdown, UiText]);
    private readonly _lists = this.createEntityQuery([UiDropdownState]);
    private readonly _themeWatch = new UiThemeWatch(builtInUiDropdownTheme());
    private readonly _metricsWatch = new UiTextMetricsWatch();

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiButtonSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._labels);
    }

    onUpdate() {
        const style = dropdownThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(style);
        const metrics = uiTextMetricsOf(this.world);
        const metricsChanged = this._metricsWatch.changed(metrics);
        const filter = themeChanged || metricsChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._labels.stream(LABEL_COMPONENTS, filter).consume(({dropdown, size, text}) => {
            const label = selectedDropdownLabel(dropdown);
            const reservedUnits = fitsWidestDropdownOption(size) ? widestDropdownLabelUnits(dropdown.options, metrics) : NO_RESERVED_COLUMNS;
            const trailingColumns = dropdownTrailingUnits(style, label, reservedUnits, metrics);
            if (text.text === label && text.trailingColumns === trailingColumns) return Unchanged;
            text.text = label;
            text.trailingColumns = trailingColumns;
            return undefined;
        });
        this._lists.stream({read: {state: UiDropdownState}}, filter).consume(({state}) => {
            if (state.popup !== NULL_ENTITY) this.paintOptions(state, style);
        });
    }

    private paintOptions(state: Readonly<UiDropdownState>, style: Readonly<UiDropdownTheme>): void {
        const entityManager = this.entityManager;
        const rows = state.optionRows;
        const box = entityManager.getComponent<UiBox>(state.popup, UiBox);
        const size = entityManager.getComponent<UiSize>(state.popup, UiSize);
        const scroll = entityManager.getComponent<UiScroll>(state.popup, UiScroll);
        if (box !== undefined && size !== undefined && scroll !== undefined) applyDropdownPopupLook(box, size, scroll, style, rows.length);
        for (let index = 0; index < rows.length; index++) {
            const highlighted = index === state.highlighted;
            const box = entityManager.getComponent<UiBox>(rows[index], UiBox);
            const text = entityManager.getComponent<UiText>(rows[index], UiText);
            const background = optionBackground(highlighted, style), foreground = optionForeground(highlighted, style);
            if (box !== undefined && box.background !== background) box.background = background;
            if (text !== undefined && text.foreground !== foreground) text.foreground = foreground;
        }
    }
}
