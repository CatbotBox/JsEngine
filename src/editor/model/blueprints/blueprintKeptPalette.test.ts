import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintReportResponse} from "../../project/blueprintReportApi";
import {reportFor, sampleState, TEST_COMPONENTS, TEST_PALETTE, TEST_PALETTE_KEY, TEST_SYSTEMS} from "./blueprintTestGraph";
import {feedFixture} from "./blueprintTestHarness";

const OTHER_PALETTE_KEY = "other-palette";

function reportWithoutPalette(paletteKey: string, generatedFile: string): BlueprintReportResponse {
    const {palette: _palette, components: _components, systems: _systems, ...rest} = reportFor(sampleState());
    return {...rest, paletteKey, generatedFile};
}

describe("the palette a blueprint report feed keeps", () => {
    test("the feed sends the key of the palette it has and fills a report that leaves the palette out with it and its known components and systems", async () => {
        const {reporter, feed} = feedFixture();
        feed.requestNow();
        await Promise.resolve();
        reporter.held[0].resolve(reportFor(sampleState()));
        await feed.whenSettled();
        feed.requestNow();
        await Promise.resolve();
        reporter.held[1].resolve(reportWithoutPalette(TEST_PALETTE_KEY, "unchanged"));
        await feed.whenSettled();
        expect(reporter.held.map(held => held.request.paletteKey)).toEqual([undefined, TEST_PALETTE_KEY]);
        expect([feed.report?.generatedFile, feed.report?.paletteKey, feed.report?.palette]).toEqual(["unchanged", TEST_PALETTE_KEY, TEST_PALETTE]);
        expect([feed.report?.components, feed.report?.systems]).toEqual([TEST_COMPONENTS, TEST_SYSTEMS]);
    });

    test("a report that leaves out a palette the feed does not have is asked for again without a key", async () => {
        const {reporter, feed, arrivals} = feedFixture();
        feed.requestNow();
        await Promise.resolve();
        reporter.held[0].resolve(reportWithoutPalette(OTHER_PALETTE_KEY, "unknown"));
        while (reporter.held.length < 2) await Promise.resolve();
        expect([feed.report, arrivals(), reporter.held[1].request.paletteKey]).toEqual([undefined, 0, undefined]);
        reporter.held[1].resolve(reportFor(sampleState()));
        await feed.whenSettled();
        expect([feed.report?.palette, arrivals()]).toEqual([TEST_PALETTE, 1]);
    });
});
