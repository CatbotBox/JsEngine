import {System, Unchanged} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiSlider} from "./uiSlider";
import {builtInUiSliderTheme, sliderThemeOf} from "./uiSliderTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {sliderLeadingColumns, sliderTrackColumns} from "./uiSliderTrack";
import {UiText} from "../node/uiText";
import {UiButtonSystem} from "./uiButtonSystem";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;

export class UiSliderLookSystem extends System {
    private readonly _sliders = this.createEntityQuery([UiSlider, UiText]);
    private readonly _themeWatch = new UiThemeWatch(builtInUiSliderTheme());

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
        this.requireAnyForUpdate(this._sliders);
    }

    onUpdate() {
        const theme = sliderThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const trackColumns = sliderTrackColumns(theme);
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._sliders.stream({read: {slider: UiSlider}, write: {text: UiText}}, filter).consume(({text}) => {
            const leadingColumns = sliderLeadingColumns(trackColumns, text.text);
            if (text.leadingColumns === leadingColumns) return Unchanged;
            text.leadingColumns = leadingColumns;
            return undefined;
        });
    }
}
