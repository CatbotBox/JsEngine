import {COLUMN_METRICS} from "./textMetrics";
import type {UiTextMetrics} from "./textMetrics";

export class UiTextMetricsWatch {
    private _metrics = COLUMN_METRICS;
    private _version = COLUMN_METRICS.version;

    public changed(metrics: UiTextMetrics): boolean {
        if (metrics === this._metrics && metrics.version === this._version) return false;
        this._metrics = metrics;
        this._version = metrics.version;
        return true;
    }
}
