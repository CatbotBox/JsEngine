import type {EditorRequest, EditorResultOf} from "../editorProtocol";

export interface ProjectPlayWorld {
    readonly running: boolean;

    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export type ProjectWorldChange = "started" | "reloaded" | "stopped";

export const PROJECT_WORLD_NOT_RUNNING = "The project's world is not running";
