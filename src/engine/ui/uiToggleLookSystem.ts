import {System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UI_TOGGLE_LOOK_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, toggleLeadingColumns} from "./uiToggleIndicator";
import {copyToggleStyle, sameToggleStyle, UiToggleStyle} from "./uiToggleStyle";

const INCLUDE_DISABLED = true;

export class UiToggleLookSystem extends System {
    private readonly _toggles = this.createEntityQuery([UiToggle, UiText]);
    private readonly _appliedTheme = new UiToggleStyle();
    private _appliedThemeSource: Readonly<UiTheme> | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_TOGGLE_LOOK_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._toggles);
    }

    onUpdate() {
        const theme = this.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
        const themeChanged = theme !== this._appliedThemeSource || !sameToggleStyle(theme.toggle, this._appliedTheme);
        if (themeChanged) {
            this._appliedThemeSource = theme;
            copyToggleStyle(this._appliedTheme, theme.toggle);
        }
        const style = theme.toggle;
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._toggles.stream({read: {toggle: UiToggle}, write: {text: UiText}}, filter).consume(({toggle, text}) => {
            const leadingColumns = toggleLeadingColumns(resolvedToggleLook(toggle, style), text.text);
            if (text.leadingColumns === leadingColumns) return Unchanged;
            text.leadingColumns = leadingColumns;
            return undefined;
        });
    }
}
