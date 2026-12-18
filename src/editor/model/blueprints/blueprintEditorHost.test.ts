import {describe, expect, test} from "../../../engine/testing/harness";
import type {EditorWorkspace} from "../editorWorkspace";
import {LoadedFileVersions} from "../loadedFileVersions";
import {MemoryProjectTree} from "../memoryProjectTree";
import {blueprintEditorHostOf, TIMER_SCHEDULER} from "./blueprintEditorHost";
import {reportFor, sampleState, TEST_TEXT_MEASURE} from "./blueprintTestGraph";
import {ManualScheduler} from "./blueprintTestHarness";

const SHORT_DELAY_MS = 1;
const SETTLE_MS = 20;

describe("the blueprint editor host", () => {
    test("the timer scheduler runs work after its delay unless cancelled first", async () => {
        const ran: string[] = [];
        TIMER_SCHEDULER.schedule(SHORT_DELAY_MS, () => ran.push("kept"));
        TIMER_SCHEDULER.schedule(SHORT_DELAY_MS, () => ran.push("cancelled"))();
        await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
        expect(ran).toEqual(["kept"]);
    });

    test("a workspace's host reads the current session's files and passes notices on", async () => {
        const notices: string[] = [];
        let files = new MemoryProjectTree("first");
        const workspace = {
            fileVersions: new LoadedFileVersions(),
            prompts: {},
            get session() {
                return {files};
            },
            notice: (level: string, text: string) => void notices.push(`${level}: ${text}`),
        } as unknown as EditorWorkspace;
        const scheduler = new ManualScheduler();
        const host = blueprintEditorHostOf(workspace, () => Promise.resolve(reportFor(sampleState())), () => TEST_TEXT_MEASURE, scheduler);
        files = new MemoryProjectTree("second");
        host.notice("info", "saved");
        expect([host.files().rootLabel, host.scheduler === scheduler, host.fileVersions === workspace.fileVersions, host.textMeasure(), notices]).toEqual(["second", true, true, TEST_TEXT_MEASURE, ["info: saved"]]);
    });
});
