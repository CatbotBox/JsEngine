import type {EditorRequest, EditorResultOf} from "../editorProtocol";
import type {EditorPlaySessions} from "./editorSession";

export interface ProjectPlayWorld {
    readonly running: boolean;
    readonly playSessions?: EditorPlaySessions;

    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export type ProjectWorldChange = "started" | "startedFromOlder" | "reloaded" | "stopped";

export const PROJECT_WORLD_NOT_RUNNING = "The project's world is not running";
