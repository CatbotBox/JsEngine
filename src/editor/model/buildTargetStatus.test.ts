import {describe, expect, test} from "../../engine/testing/harness";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {PackageResult, TargetFeatureReport, TargetReportResult} from "../project/projectServerApi";
import {buildActionsBlocked, buildNoticeText, buildReportLines, buildTargetStatusText} from "./buildTargetStatus";
import {BuildWindowModel} from "./buildWindowModel";

const UNAVAILABLE = "This project server cannot build";
const FAILING_WEB: TargetFeatureReport = {
    ok: false,
    target: "web",
    bundles: [{bundle: "web.js", target: "web", modules: 4, problems: [
        {symbol: "process", file: "src/save.ts", line: 3, column: 5, missing: {anyOf: [], allOf: ["node"]}, chain: ["src/main.ts", "src/save.ts"]},
    ]}],
    errors: ["src/main.ts(1,1): error TS1005"],
};

function modelOf(report: (target: ProjectTarget) => Promise<TargetReportResult>, packaged: Promise<PackageResult> = Promise.resolve({ok: true, output: []})): BuildWindowModel {
    return new BuildWindowModel({
        readManifest: async () => JSON.stringify({name: "Game", targets: {web: {}, window: {}}}),
        targetReport: report,
        packageProject: () => packaged,
        log: () => undefined,
    });
}

describe("build target status texts (shared by both Build windows)", () => {
    test("a target reads not built, building, then its report summary, and the window target adds its package result", async () => {
        let finish: ((result: TargetReportResult) => void) | undefined;
        const model = modelOf(() => new Promise(resolve => finish = resolve));
        await model.load();
        expect([buildTargetStatusText(model, "web"), buildActionsBlocked(model, undefined)]).toEqual(["Not built yet", false]);
        const building = model.build("web");
        expect([buildTargetStatusText(model, "web"), buildTargetStatusText(model, "window"), buildActionsBlocked(model, undefined)]).toEqual(["Building…", "Waiting…", true]);
        finish?.({report: FAILING_WEB, output: []});
        await building;
        expect(buildTargetStatusText(model, "web")).toBe("the web build failed");
        await model.packageWindow();
        expect(buildTargetStatusText(model, "window")).toBe("Not built yet; Packaged");
    });

    test("report lines list the errors, then each missing feature with its location; the notice joins the reasons", async () => {
        const model = modelOf(async () => ({report: FAILING_WEB, output: []}));
        await model.load();
        await model.build("web");
        expect(buildReportLines(model.reportOf("web")!)).toEqual(["src/main.ts(1,1): error TS1005", "web lacks node: src/save.ts:3:5 uses process, via src/main.ts"]);
        expect([buildNoticeText(model, UNAVAILABLE), buildNoticeText(model, undefined), buildActionsBlocked(model, UNAVAILABLE)]).toEqual([UNAVAILABLE, "", true]);
    });
});
