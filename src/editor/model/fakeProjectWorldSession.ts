import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorRequest, EditorResultOf, EditorServiceState} from "../editorProtocol";
import type {EditorEventSource, EditorSession} from "./editorSession";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectSceneViews} from "./projectSceneViews";
import type {ProjectServerServices} from "./projectServerServices";
import type {ProjectWorldSession} from "./projectWorldSession";

const NO_TICK_TIMES = {ticks: 0, tickMsTotal: 0, timeMs: 0};

const FAKE_PROJECT_NAME = "Fake project";

export class FakeProjectWorldSession implements Pick<ProjectWorldSession, "running" | "request" | "frames" | "sceneViews" | "sendInput" | "dispose" | "editorSessionOver" | "services"> {
    public running = true;
    public failing = false;
    public readonly frames: ProjectWorldFrames;
    public readonly sceneViews: ProjectSceneViews;
    public readonly requests: EditorRequest[] = [];
    public readonly sentInput: InputEvent[] = [];
    public state: EditorServiceState = {mode: "edit", gameplayTicks: 0, worldStoppedError: null};
    public editorSession: EditorSession | undefined = undefined;
    public services: ProjectServerServices | undefined = undefined;

    public constructor(backend: RenderBackendKind) {
        this.frames = new ProjectWorldFrames(backend);
        this.sceneViews = new ProjectSceneViews(backend, () => FAKE_PROJECT_NAME, () => undefined);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request);
        if (this.failing) return Promise.reject(new Error(`${request.op} failed`));
        if (request.op === "getTickStats") return Promise.resolve({...NO_TICK_TIMES, gameplayTicks: this.state.gameplayTicks} as EditorResultOf<R>);
        if (request.op === "setMode") this.state = {...this.state, mode: request.mode};
        else if (request.op === "step") this.state = {...this.state, mode: "paused", gameplayTicks: this.state.gameplayTicks + 1};
        return Promise.resolve(this.state as EditorResultOf<R>);
    }

    public editorSessionOver(events: EditorEventSource): EditorSession | undefined {
        return this.editorSession === undefined ? undefined : {...this.editorSession, events};
    }

    public sendInput(events: readonly InputEvent[]): void {
        this.sentInput.push(...events);
    }

    public dispose(): void {
        this.running = false;
    }
}
