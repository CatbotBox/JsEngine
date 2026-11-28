import {NULL_ENTITY, System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UiBox} from "./uiBox";
import {UiDropdown} from "./uiDropdown";
import {dropdownTrailingColumns, selectedDropdownLabel} from "./uiDropdownIndicator";
import {optionBackground, optionForeground} from "./uiDropdownOptions";
import {UiDropdownState} from "./uiDropdownState";
import {copyDropdownStyle, sameDropdownStyle, UiDropdownStyle} from "./uiDropdownStyle";
import {UI_DROPDOWN_LOOK_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const INCLUDE_DISABLED = true;

export class UiDropdownLookSystem extends System {
    private readonly _labels = this.createEntityQuery([UiDropdown, UiText]);
    private readonly _lists = this.createEntityQuery([UiDropdownState]);
    private readonly _appliedTheme = new UiDropdownStyle();
    private _appliedThemeSource: Readonly<UiTheme> | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_DROPDOWN_LOOK_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._labels);
    }

    onUpdate() {
        const theme = this.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
        const themeChanged = theme !== this._appliedThemeSource || !sameDropdownStyle(theme.dropdown, this._appliedTheme);
        if (themeChanged) {
            this._appliedThemeSource = theme;
            copyDropdownStyle(this._appliedTheme, theme.dropdown);
        }
        const style = theme.dropdown;
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._labels.stream({read: {dropdown: UiDropdown}, write: {text: UiText}}, filter).consume(({dropdown, text}) => {
            const label = selectedDropdownLabel(dropdown);
            const trailingColumns = dropdownTrailingColumns(style, label);
            if (text.text === label && text.trailingColumns === trailingColumns) return Unchanged;
            text.text = label;
            text.trailingColumns = trailingColumns;
            return undefined;
        });
        this._lists.stream({read: {state: UiDropdownState}}, filter).consume(({state}) => {
            if (state.popup !== NULL_ENTITY) this.paintOptions(state, style);
        });
    }

    private paintOptions(state: Readonly<UiDropdownState>, style: Readonly<UiDropdownStyle>): void {
        const entityManager = this.entityManager;
        const rows = state.optionRows;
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
