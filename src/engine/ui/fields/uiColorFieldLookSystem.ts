import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core/system";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiButtonSystem} from "../controls/uiButtonSystem";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiText} from "../node/uiText";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {UiColorField} from "./uiColorField";
import {colorFieldLeadingColumns} from "./uiColorFieldColumns";
import {builtInUiColorFieldTheme, colorFieldThemeOf} from "./uiColorFieldTheme";
import {UiThemeWatch} from "../uiThemeWatch";

const INCLUDE_DISABLED = true;
const FIELD_LOOK_COMPONENTS = {read: {field: UiColorField}, write: {text: UiText}};

export class UiColorFieldLookSystem extends System {
    private readonly _fields = this.createEntityQuery([UiColorField, UiText]);
    private readonly _changedFields = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyField = {includeDisabled: INCLUDE_DISABLED};
    private readonly _themeWatch = new UiThemeWatch(builtInUiColorFieldTheme());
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
        this.requireAnyForUpdate(this._fields);
    }

    onUpdate() {
        const theme = colorFieldThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const metrics = uiTextMetricsOf(this.world), metricsChanged = this._metricsWatch.changed(metrics);
        this._changedFields.filterLastUpdated = this.lastUpdateStamp;
        this._fields.stream(FIELD_LOOK_COMPONENTS, themeChanged || metricsChanged ? this._everyField : this._changedFields).consume(({text}) => {
            const leadingColumns = colorFieldLeadingColumns(theme, text.text, metrics);
            if (text.leadingColumns === leadingColumns) return Unchanged;
            text.leadingColumns = leadingColumns;
            return undefined;
        });
    }
}
