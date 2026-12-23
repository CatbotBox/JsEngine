import {System, Unchanged} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiText} from "../node/uiText";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, toggleLeadingColumns} from "./uiToggleIndicator";
import {builtInUiToggleTheme, toggleThemeOf} from "./uiToggleTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {UiButtonSystem} from "./uiButtonSystem";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;

export class UiToggleLookSystem extends System {
    private readonly _toggles = this.createEntityQuery([UiToggle, UiText]);
    private readonly _themeWatch = new UiThemeWatch(builtInUiToggleTheme());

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
        this.requireAnyForUpdate(this._toggles);
    }

    onUpdate() {
        const theme = toggleThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._toggles.stream({read: {toggle: UiToggle}, write: {text: UiText}}, filter).consume(({toggle, text}) => {
            const leadingColumns = toggleLeadingColumns(resolvedToggleLook(toggle, theme), text.text);
            if (text.leadingColumns === leadingColumns) return Unchanged;
            text.leadingColumns = leadingColumns;
            return undefined;
        });
    }
}
