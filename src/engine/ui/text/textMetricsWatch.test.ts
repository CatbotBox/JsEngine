import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, RescalableFakeTextMetrics} from "../../testing/fakeTextMetrics";
import {COLUMN_METRICS} from "./textMetrics";
import {UiTextMetricsWatch} from "./textMetricsWatch";

const DOUBLED = 2;

describe("UiTextMetricsWatch", () => {
    test("reports a change once per new metrics object or version, starting from column metrics", () => {
        const watch = new UiTextMetricsWatch();
        const rescalable = new RescalableFakeTextMetrics();
        const seen = [watch.changed(COLUMN_METRICS), watch.changed(FAKE_TEXT_METRICS), watch.changed(FAKE_TEXT_METRICS), watch.changed(rescalable)];
        rescalable.rescale(DOUBLED);
        seen.push(watch.changed(rescalable), watch.changed(rescalable), watch.changed(COLUMN_METRICS));
        expect(seen).toEqual([false, true, false, true, true, false, true]);
    });
});
