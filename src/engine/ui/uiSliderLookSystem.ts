import {System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UiSlider} from "./uiSlider";
import {sliderThemeOf, UiSliderThemeWatch} from "./uiSliderTheme";
import {sliderLeadingColumns, sliderTrackColumns} from "./uiSliderTrack";
import {UI_SLIDER_LOOK_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";

const INCLUDE_DISABLED = true;

export class UiSliderLookSystem extends System {
    private readonly _sliders = this.createEntityQuery([UiSlider, UiText]);
    private readonly _themeWatch = new UiSliderThemeWatch();

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_SLIDER_LOOK_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._sliders);
    }

    onUpdate() {
        const theme = sliderThemeOf(this.world);
        const themeChanged = this._themeWatch.differs(theme);
        if (themeChanged) this._themeWatch.record(theme);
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
