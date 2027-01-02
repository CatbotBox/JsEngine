import type {HostedWorker} from "../../engine/hostedWorlds/hostedWorld";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorRequest, EditorResultOf, EditorServiceState} from "../editorProtocol";
import type {GameTarget} from "../project/editorSettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {EditorEventSource, EditorPlaySessions, EditorSession} from "./editorSession";
import {FakePlaySessions} from "./fakePlaySessions";
import {ProjectClientViews} from "./projectClientViews";
import {projectWorldTarget} from "./projectWorldTargets";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectSceneViews} from "./projectSceneViews";
import type {ServerTrouble} from "./projectServerReturn";
import type {ProjectServerServices} from "./projectServerServices";
import type {ProjectWorldSession} from "./projectWorldSession";
import {ProjectWorldTextInput} from "./projectWorldTextInput";
import type {WorldTrouble} from "./worldTrouble";

const NO_TICK_TIMES = {ticks: 0, tickMsTotal: 0, timeMs: 0, entityCount: 0};

const FAKE_PROJECT_NAME = "Fake project";

type FakedSessionMembers = "running" | "request" | "frames" | "sceneViews" | "sendInput" | "dispose" | "editorSessionOver" | "services" | "gameTarget" | "pixelScale" | "switchTarget" | "textInput" | "playSessions" | "clientViews" | "networkPlaySettings" | "hostedWorker" | "trouble" | "restart" | "keepWaiting" | "serverTrouble" | "pairAgain";

export class FakeProjectWorldSession implements Pick<ProjectWorldSession, FakedSessionMembers> {
    public withoutCode = false;
    public codeErrors: readonly string[] | undefined;
    public running = true;
    public textInput: ProjectWorldTextInput | undefined = new ProjectWorldTextInput();
    public failing = false;
    public readonly frames: ProjectWorldFrames;
    public readonly sceneViews: ProjectSceneViews;
    public readonly clientViews: ProjectClientViews;
    public playSessions: EditorPlaySessions = new FakePlaySessions();
    public networkPlaySettings: NetworkPlaySettingsStore | undefined = undefined;
    public hostedWorker: HostedWorker | undefined = undefined;
    public readonly requests: EditorRequest[] = [];
    public readonly sentInput: InputEvent[] = [];
    public readonly switchedTo: GameTarget[] = [];
    public state: EditorServiceState = {mode: "edit", gameplayTicks: 0, worldStoppedError: null};
    public editorSession: EditorSession | undefined = undefined;
    public trouble: WorldTrouble | undefined = undefined;
    public restarts = 0;
    public waits = 0;
    public serverTrouble: ServerTrouble | undefined = undefined;
    public pairingProblem: string | undefined = undefined;
    public readonly typedCodes: string[] = [];
    public services: ProjectServerServices | undefined = undefined;
    public gameTarget: GameTarget;
    public pixelScale: number | undefined = undefined;

    public constructor(backend: RenderBackendKind) {
        this.frames = new ProjectWorldFrames(backend);
        this.sceneViews = new ProjectSceneViews(backend, () => FAKE_PROJECT_NAME, () => undefined);
        this.clientViews = new ProjectClientViews(backend);
        this.gameTarget = projectWorldTarget(backend);
    }

    public restart(): void {
        this.restarts++;
    }

    public pairAgain(code: string): Promise<string | undefined> {
        this.typedCodes.push(code);
        return Promise.resolve(this.pairingProblem);
    }

    public keepWaiting(): void {
        this.waits++;
    }

    public switchTarget(gameTarget: GameTarget): Promise<void> {
        this.switchedTo.push(gameTarget);
        this.gameTarget = gameTarget;
        return Promise.resolve();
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
