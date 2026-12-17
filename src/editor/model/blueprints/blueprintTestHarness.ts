import {migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintReport, BlueprintReportRequest} from "../../project/blueprintReportApi";
import type {EditorNoticeLevel} from "../editorSession";
import {RecordingEditorPrompts} from "../editorWorkspaceTestHarness";
import {LoadedFileVersions} from "../loadedFileVersions";
import {MemoryProjectTree} from "../memoryProjectTree";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import type {BlueprintScheduler} from "./blueprintReportFeed";
import {GRAPH_PATH, reportFor, sampleText} from "./blueprintTestGraph";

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
    resolve(report: BlueprintReport): void;
    reject(error: Error): void;
}

export class ScriptedReporter {
    public readonly held: HeldReport[] = [];
    public holding = false;
    public failure: Error | undefined;

    public readonly report = (request: BlueprintReportRequest): Promise<BlueprintReport> => {
        if (this.failure !== undefined) return Promise.reject(this.failure);
        if (!this.holding) return Promise.resolve(reportFor(migrateBlueprintJson(request.text)));
        return new Promise((resolve, reject) => this.held.push({request, resolve, reject}));
    };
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
        notice: (level: EditorNoticeLevel, text: string) => notices.push(`${level}: ${text}`),
    };
    return {files, prompts, scheduler, reporter, notices, host};
}
