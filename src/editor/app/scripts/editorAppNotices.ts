import type {EditorNoticeLevel} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export interface EditorAppNotice {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

function noUnfollow(): void {
}

export class EditorAppNotices {
    private readonly _pending: EditorAppNotice[] = [];
    private _latest: EditorAppNotice | undefined;
    private _followed: EditorWorkspace | undefined;
    private _unfollow: () => void = noUnfollow;

    public add(level: EditorNoticeLevel, text: string): void {
        this._latest = {level, text};
        this._pending.push(this._latest);
    }

    public get latest(): EditorAppNotice | undefined {
        return this._latest;
    }

    public forgetLatest(): void {
        this._latest = undefined;
    }

    public follow(workspaceOrNone: EditorWorkspace | undefined): void {
        if (workspaceOrNone === this._followed) return;
        this._unfollow();
        this._followed = workspaceOrNone;
        this._unfollow = workspaceOrNone === undefined ? noUnfollow : workspaceOrNone.on("status", () => this.add(workspaceOrNone.status.level, workspaceOrNone.status.text));
    }

    public drain(): EditorAppNotice[] {
        return this._pending.splice(0);
    }
}
