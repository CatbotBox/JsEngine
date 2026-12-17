import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintReport} from "../../project/blueprintReportApi";
import {BLUEPRINT_REPORT_DELAY_MS, BlueprintReportFeed} from "./blueprintReportFeed";
import {reportFor, sampleState, sampleText} from "./blueprintTestGraph";
import {ManualScheduler, ScriptedReporter} from "./blueprintTestHarness";

const PATH = "graph.blueprint.json";
const FAILURE_TEXT = "server down";

function feedFixture() {
    const scheduler = new ManualScheduler(), reporter = new ScriptedReporter();
    let text = sampleText(), arrivals = 0;
    const feed = new BlueprintReportFeed(reporter.report, scheduler, () => ({path: PATH, text}), () => arrivals++);
    reporter.holding = true;
    return {scheduler, reporter, feed, setText: (next: string) => text = next, arrivals: () => arrivals};
}

function reportNamed(id: string): BlueprintReport {
    return {...reportFor(sampleState()), generatedFile: id};
}

describe("the blueprint report feed", () => {
    test("requests made soon are debounced into one request of the text at the time it fires", () => {
        const {scheduler, reporter, feed, setText} = feedFixture();
        feed.requestSoon();
        feed.requestSoon();
        setText("second");
        expect([scheduler.pending, reporter.held.length, feed.waiting, scheduler.delays]).toEqual([1, 0, true, [BLUEPRINT_REPORT_DELAY_MS, BLUEPRINT_REPORT_DELAY_MS]]);
        scheduler.runAll();
        return Promise.resolve().then(() => expect(reporter.held.map(held => held.request.text)).toEqual(["second"]));
    });

    test("a response older than the latest request is ignored", async () => {
        const {reporter, feed, arrivals} = feedFixture();
        feed.requestNow();
        feed.requestNow();
        await Promise.resolve();
        const [older, newer] = reporter.held;
        newer.resolve(reportNamed("newer"));
        older.resolve(reportNamed("older"));
        await feed.whenSettled();
        expect([feed.report?.generatedFile, arrivals()]).toEqual(["newer", 1]);
    });

    test("a failed request keeps the previous report and records the error until a request succeeds", async () => {
        const {reporter, feed} = feedFixture();
        reporter.holding = false;
        feed.requestNow();
        await feed.whenSettled();
        reporter.failure = new Error(FAILURE_TEXT);
        feed.requestNow();
        await feed.whenSettled();
        expect([feed.report?.nodes.length, feed.error]).toEqual([4, FAILURE_TEXT]);
        reporter.failure = undefined;
        feed.requestNow();
        await feed.whenSettled();
        expect(feed.error).toBeUndefined();
    });

    test("a waiter runs on the first report requested after it, and disposal drops waiters and late responses", async () => {
        const {reporter, feed} = feedFixture();
        const seen: string[] = [];
        feed.requestNow();
        feed.afterNextReport(report => seen.push(report.generatedFile));
        await Promise.resolve();
        reporter.held[0].resolve(reportNamed("before"));
        await feed.whenSettled();
        feed.requestNow();
        await Promise.resolve();
        reporter.held[1].resolve(reportNamed("after"));
        await feed.whenSettled();
        feed.afterNextReport(report => seen.push(report.generatedFile));
        feed.requestNow();
        feed.dispose();
        await Promise.resolve();
        reporter.held[2].resolve(reportNamed("late"));
        await feed.whenSettled();
        expect([seen, feed.report?.generatedFile]).toEqual([["after"], "after"]);
    });
});
