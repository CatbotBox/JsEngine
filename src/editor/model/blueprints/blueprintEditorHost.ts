import type {EditorWorkspace} from "../editorWorkspace";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import type {BlueprintReporter, BlueprintScheduler} from "./blueprintReportFeed";

export const TIMER_SCHEDULER: BlueprintScheduler = {
    schedule: (delayMs, work) => {
        const timer = setTimeout(work, delayMs);
        return () => clearTimeout(timer);
    },
};

export function blueprintEditorHostOf(workspace: EditorWorkspace, reporter: BlueprintReporter, scheduler: BlueprintScheduler = TIMER_SCHEDULER): BlueprintEditorHost {
    return {
        fileVersions: workspace.fileVersions,
        prompts: workspace.prompts,
        reporter,
        scheduler,
        files: () => workspace.session.files,
        notice: (level, text) => workspace.notice(level, text),
    };
}
