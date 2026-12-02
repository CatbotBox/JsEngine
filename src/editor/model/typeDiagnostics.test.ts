import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorConsoleLevel} from "../editorProtocol";
import type {WorkspaceStatus, WorkspaceTopic} from "./editorWorkspace";
import {TypeDiagnosticsReporter, typeDiagnosticsStatusText} from "./typeDiagnostics";
import type {DiagnosticsWorkspace} from "./typeDiagnostics";

const REMOVED_KEY = "scripts/rules.ts:4:19 Property 'lives' does not exist on type 'GameConfig'.";
const WRONG_TYPE = "scripts/hud.ts:2:7 Type 'string' is not assignable to type 'number'.";
const OTHER_NOTICE: WorkspaceStatus = {level: "warn", text: "Something else happened"};

class RecordingWorkspace implements DiagnosticsWorkspace {
    public status: WorkspaceStatus = {level: "info", text: ""};
    public readonly logged: string[] = [];
    public statusEmits = 0;

    public log(level: EditorConsoleLevel, text: string): void {
        this.logged.push(`${level} ${text}`);
    }

    public emit(topic: WorkspaceTopic): void {
        if (topic === "status") this.statusEmits++;
    }
}

describe("type diagnostics in the editor", () => {
    test("each diagnostic becomes one console error and the status names the first", () => {
        const workspace = new RecordingWorkspace();
        new TypeDiagnosticsReporter().report(workspace, [REMOVED_KEY, WRONG_TYPE]);
        expect(workspace.logged).toEqual([`error ${REMOVED_KEY}`, `error ${WRONG_TYPE}`]);
        expect(workspace.status).toEqual({level: "error", text: typeDiagnosticsStatusText([REMOVED_KEY, WRONG_TYPE])});
        expect(workspace.status.text).toBe(`The game code has type errors (2, the game still runs): ${REMOVED_KEY}`);
    });

    test("an unchanged report is not repeated, and a clean rebuild clears the notice", () => {
        const workspace = new RecordingWorkspace();
        const reporter = new TypeDiagnosticsReporter();
        reporter.report(workspace, [REMOVED_KEY]);
        reporter.report(workspace, [REMOVED_KEY]);
        expect([workspace.logged.length, workspace.statusEmits]).toEqual([1, 1]);
        reporter.report(workspace, []);
        expect([workspace.status, workspace.statusEmits]).toEqual([{level: "info", text: ""}, 2]);
    });

    test("a clean rebuild leaves another notice that replaced the type errors alone", () => {
        const workspace = new RecordingWorkspace();
        const reporter = new TypeDiagnosticsReporter();
        reporter.report(workspace, [REMOVED_KEY]);
        workspace.status = OTHER_NOTICE;
        reporter.report(workspace, []);
        expect([workspace.status, workspace.statusEmits]).toEqual([OTHER_NOTICE, 1]);
    });
});
