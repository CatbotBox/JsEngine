import {describe, expect, test} from "../../engine/testing/harness";
import {BUILD_WARNINGS_TITLE, GameCodeReport, TYPE_ERRORS_FIXED} from "./gameCodeReport";
import {typeDiagnosticsStatusText} from "./typeDiagnostics";

const REMOVED_KEY = "scripts/rules.ts:4:19 Property 'lives' does not exist on type 'GameConfig'.";
const WRONG_TYPE = "scripts/hud.ts:2:7 Type 'string' is not assignable to type 'number'.";
const BROKEN_EXTENSIONS = "The editor extensions did not build: editor/extensions.ts:3:1 Unexpected end of file";
const CLEAN = {warnings: []};

function recordingReport(): {report: GameCodeReport, shown: string[]} {
    const shown: string[] = [];
    const recorded = (channel: string) => (level: string, text: string) => void shown.push(`${channel} ${level}: ${text}`);
    return {report: new GameCodeReport({log: recorded("log"), toast: recorded("toast"), notice: recorded("notice")}), shown};
}

describe("what a build of the game code reports in the editor", () => {
    test("each type error is a line in the Console under one toast that names the first; the same errors again say nothing, and a clean build says they are gone", () => {
        const {report, shown} = recordingReport();
        report.built(CLEAN);
        expect(shown).toEqual([]);
        report.built({warnings: [], typeDiagnostics: [REMOVED_KEY, WRONG_TYPE]});
        report.built({warnings: [], typeDiagnostics: [REMOVED_KEY, WRONG_TYPE]});
        expect(shown.splice(0)).toEqual([`log error: ${REMOVED_KEY}`, `log error: ${WRONG_TYPE}`, `toast error: ${typeDiagnosticsStatusText([REMOVED_KEY, WRONG_TYPE])}`]);
        report.built(CLEAN);
        report.built(CLEAN);
        expect(shown).toEqual([`toast info: ${TYPE_ERRORS_FIXED}`]);
    });

    test("build warnings are one notice until they change, and a project opened again reports them again", () => {
        const {report, shown} = recordingReport();
        const warned = {warnings: [BROKEN_EXTENSIONS]};
        report.built(warned);
        report.built(warned);
        expect(shown.splice(0)).toEqual([`notice warn: ${BUILD_WARNINGS_TITLE}\n${BROKEN_EXTENSIONS}`]);
        report.forget();
        report.built(warned);
        expect(shown.length).toBe(1);
    });
});
