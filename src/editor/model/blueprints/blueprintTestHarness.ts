import {migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../../project/blueprintReportApi";
import type {EditorNoticeLevel} from "../editorSession";
import {RecordingEditorPrompts} from "../editorWorkspaceTestHarness";
import {LoadedFileVersions} from "../loadedFileVersions";
import {MemoryProjectTree} from "../memoryProjectTree";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import {BlueprintReportFeed} from "./blueprintReportFeed";
import type {BlueprintScheduler} from "./blueprintReportFeed";
import {GRAPH_PATH, reportFor, sampleText, TEST_TEXT_MEASURE} from "./blueprintTestGraph";

export class ManualScheduler implements BlueprintScheduler {
    public readonly delays: number[] = [];
    private queued: (() => void)[] = [];

    public get pending(): number {
        return this.queued.length;
    }

    public schedule(delayMs: number, work: () => void): () => void {
        this.delays.push(delayMs);
        this.queued.push(work);
        return () => {
            this.queued = this.queued.filter(each => each !== work);
        };
    }

    public runAll(): void {
        for (const work of this.queued.splice(0)) work();
    }
}

export interface HeldReport {
    readonly request: BlueprintReportRequest;
    resolve(report: BlueprintReportResponse): void;
    reject(error: Error): void;
}

export class ScriptedReporter {
    public readonly held: HeldReport[] = [];
    public holding = false;
    public failure: Error | undefined;

    public readonly report = (request: BlueprintReportRequest): Promise<BlueprintReportResponse> => {
        if (this.failure !== undefined) return Promise.reject(this.failure);
        if (!this.holding) return Promise.resolve(reportFor(migrateBlueprintJson(request.text)));
        return new Promise((resolve, reject) => this.held.push({request, resolve, reject}));
    };
}

export function feedFixture() {
    const scheduler = new ManualScheduler(), reporter = new ScriptedReporter();
    let text = sampleText(), arrivals = 0;
    const feed = new BlueprintReportFeed(reporter.report, scheduler, () => ({path: GRAPH_PATH, text}), () => arrivals++);
    reporter.holding = true;
    return {scheduler, reporter, feed, setText: (next: string) => text = next, arrivals: () => arrivals};
}

export interface BlueprintFixture {
    readonly files: MemoryProjectTree;
    readonly prompts: RecordingEditorPrompts;
    readonly scheduler: ManualScheduler;
    readonly reporter: ScriptedReporter;
    readonly notices: string[];
    readonly host: BlueprintEditorHost;
}

export async function blueprintFixture(): Promise<BlueprintFixture> {
    const files = new MemoryProjectTree();
    await files.write(GRAPH_PATH, sampleText());
    const prompts = new RecordingEditorPrompts(), scheduler = new ManualScheduler(), reporter = new ScriptedReporter();
    const notices: string[] = [];
    const host: BlueprintEditorHost = {
        fileVersions: new LoadedFileVersions(),
        prompts,
        reporter: reporter.report,
        scheduler,
        files: () => files,
        textMeasure: () => TEST_TEXT_MEASURE,
        notice: (level: EditorNoticeLevel, text: string) => notices.push(`${level}: ${text}`),
    };
    return {files, prompts, scheduler, reporter, notices, host};
}
