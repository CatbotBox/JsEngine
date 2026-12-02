import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorRequest, EditorResultOf, EditorServiceState} from "../editorProtocol";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldSession} from "./projectWorldSession";

export class FakeProjectWorldSession implements Pick<ProjectWorldSession, "running" | "request" | "frames" | "sendInput" | "dispose"> {
    public running = true;
    public failing = false;
    public readonly frames: ProjectWorldFrames;
    public readonly requests: EditorRequest[] = [];
    public readonly sentInput: InputEvent[] = [];
    public state: EditorServiceState = {mode: "edit", gameplayTicks: 0, worldStoppedError: null};

    public constructor(backend: RenderBackendKind) {
        this.frames = new ProjectWorldFrames(backend);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request);
        if (this.failing) return Promise.reject(new Error(`${request.op} failed`));
        if (request.op === "setMode") this.state = {...this.state, mode: request.mode};
        else if (request.op === "step") this.state = {...this.state, mode: "paused", gameplayTicks: this.state.gameplayTicks + 1};
        return Promise.resolve(this.state as EditorResultOf<R>);
    }

    public sendInput(events: readonly InputEvent[]): void {
        this.sentInput.push(...events);
    }

    public dispose(): void {
        this.running = false;
    }
}
