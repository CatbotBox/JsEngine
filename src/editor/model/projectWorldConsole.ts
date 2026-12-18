import type {EditorEvent} from "../editorProtocol";
import {ConsoleLog, NOTICE_CONSOLE_LEVELS} from "./consoleLog";
import type {EditorNoticeLevel} from "./editorSession";
import {worldStoppedText} from "./playModeRules";

export class ProjectWorldConsole {
    public readonly log: ConsoleLog;

    public constructor(private readonly nowMs: () => number, capacity?: number) {
        this.log = new ConsoleLog(capacity);
    }

    public notice(level: EditorNoticeLevel, text: string, stack?: string): void {
        this.log.add(NOTICE_CONSOLE_LEVELS[level], text, this.nowMs(), stack);
    }

    public receive(event: EditorEvent): void {
        if (event.kind === "console") this.log.add(event.level, event.text, event.timeMs, event.stack, event.blueprint);
        else if (event.kind === "worldStopped") this.notice("error", worldStoppedText(event.error), event.stack);
    }
}
