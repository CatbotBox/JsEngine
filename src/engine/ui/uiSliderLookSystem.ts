import {System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UiSlider} from "./uiSlider";
import {copySliderStyle, sameSliderStyle, UiSliderStyle} from "./uiSliderStyle";
import {sliderLeadingColumns, sliderTrackColumns} from "./uiSliderTrack";
import {UI_SLIDER_LOOK_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const INCLUDE_DISABLED = true;

export class UiSliderLookSystem extends System {
    private readonly _sliders = this.createEntityQuery([UiSlider, UiText]);
    private readonly _appliedTheme = new UiSliderStyle();
    private _appliedThemeSource: Readonly<UiTheme> | undefined;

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
        const theme = this.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
        const themeChanged = theme !== this._appliedThemeSource || !sameSliderStyle(theme.slider, this._appliedTheme);
        if (themeChanged) {
            this._appliedThemeSource = theme;
            copySliderStyle(this._appliedTheme, theme.slider);
        }
        const trackColumns = sliderTrackColumns(theme.slider);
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
