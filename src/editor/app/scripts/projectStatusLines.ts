import type {EditorNoticeLevel} from "../../model/editorSession";

export const MAX_PROJECT_STATUS_LINES = 20;
export const NO_PROJECT_STATUS = "No project: open one with jsengine edit --app --project <folder>";
export const NO_PROJECT_WORLD_HOST_STATUS = "This host cannot run the project: the editor app runs projects only on the web and window targets";
export const NO_RENDER_BACKEND_STATUS = "The editor app has no render backend, so it cannot show the project";

const LEVEL_PREFIXES: Readonly<Record<EditorNoticeLevel, string>> = {info: "", warn: "Warning: ", error: "Error: "};
const LINE_BREAK = "\n";

export class ProjectStatusLines {
    private readonly _lines: string[] = [];
    private _text = "";

    public get text(): string {
        return this._text;
    }

    public add(level: EditorNoticeLevel, text: string): void {
        this._lines.push(LEVEL_PREFIXES[level] + text);
        const excess = this._lines.length - MAX_PROJECT_STATUS_LINES;
        if (excess > 0) this._lines.splice(0, excess);
        this._text = this._lines.join(LINE_BREAK);
    }
}
