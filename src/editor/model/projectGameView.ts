import type {InputEvent} from "../../engine/input/inputEvent";
import type {EditorRequest, EditorResultOf} from "../editorProtocol";
import type {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldInput} from "./projectWorldInput";
import type {ProjectWorldSession} from "./projectWorldSession";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";

export const NO_CLIENT = 0;

export interface ProjectGameView {
    readonly frames: ProjectWorldFrames;
    readonly input: ProjectWorldInput;
    readonly textInput: ProjectWorldTextInput | undefined;
    sendInput(events: readonly InputEvent[]): void;
    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export type ProjectGameViewSession = Pick<ProjectWorldSession, "frames" | "textInput" | "sendInput" | "request">;

export class ProjectSessionGameView implements ProjectGameView {
    public constructor(public readonly session: ProjectGameViewSession, public readonly input: ProjectWorldInput) {
    }

    public get frames(): ProjectWorldFrames {
        return this.session.frames;
    }

    public get textInput(): ProjectWorldTextInput | undefined {
        return this.session.textInput;
    }

    public sendInput(events: readonly InputEvent[]): void {
        this.session.sendInput(events);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return this.session.request(request);
    }
}
