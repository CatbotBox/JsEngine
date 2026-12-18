import type {SystemErrorHandler} from "../../engine/core/debugWorld";
import type {System} from "../../engine/core";
import type {EditorMode} from "../editorProtocol";
import {BlueprintFailures} from "./blueprintFailures";

export function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function recordedAsNew(reportedMessages: Set<string>, error: unknown): boolean {
    const message = errorText(error);
    if (reportedMessages.has(message)) return false;
    reportedMessages.add(message);
    return true;
}

export class EditorErrorReporter implements SystemErrorHandler {
    private readonly reportedSystemMessages = new WeakMap<System, Set<string>>();
    private readonly reportedFrameMessages = new Set<string>();

    public constructor(private readonly failures = new BlueprintFailures()) {
    }

    public systemFailed(system: System, error: unknown): void {
        const source = this.failures.takeFailureSource(system);
        let reported = this.reportedSystemMessages.get(system);
        if (reported === undefined) {
            reported = new Set();
            this.reportedSystemMessages.set(system, reported);
        }
        if (recordedAsNew(reported, error)) console.error(this.failures.failure(system, error, source));
    }

    public systemRecovered(system: System): void {
        this.reportedSystemMessages.delete(system);
    }

    public frameFailed(mode: EditorMode, error: unknown): void {
        if (recordedAsNew(this.reportedFrameMessages, error)) console.error(`Editor: a frame failed in ${mode} mode:`, error);
    }

    public frameCompleted(): void {
        this.reportedFrameMessages.clear();
    }
}
