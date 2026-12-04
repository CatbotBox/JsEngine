import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorRequest, EditorResultOf} from "../editorProtocol";
import {clientViewId, FIRST_CLIENT} from "../project/dockPanelIds";
import type {ClientViewId} from "../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../project/dockPanelTitles";
import {clientSessionLabel} from "./networkPlaySessions";
import type {NetworkPlayViews} from "./networkPlaySessions";
import type {ProjectGameView} from "./projectGameView";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectWorldInput} from "./projectWorldInput";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";

export interface ProjectClientWorldLink {
    readonly textInput: ProjectWorldTextInput;
    sendInput(events: readonly InputEvent[]): void;
    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export function clientGameViewTitle(client: number): string {
    return `${DOCK_PANEL_TITLES.game} (${clientSessionLabel(client)})`;
}

export class ProjectClientView implements ProjectGameView {
    public readonly frames: ProjectWorldFrames;
    public readonly input = new ProjectWorldInput();
    public readonly panel: ClientViewId;
    public readonly title: string;
    private world: ProjectClientWorldLink | undefined;

    public constructor(public readonly client: number, backend: RenderBackendKind) {
        this.frames = new ProjectWorldFrames(backend);
        this.panel = clientViewId(client);
        this.title = clientGameViewTitle(client);
    }

    public get textInput(): ProjectWorldTextInput | undefined {
        return this.world?.textInput;
    }

    public attach(world: ProjectClientWorldLink): void {
        this.world = world;
        this.input.worldChanged();
    }

    public detach(world: ProjectClientWorldLink): void {
        if (this.world === world) this.world = undefined;
    }

    public sendInput(events: readonly InputEvent[]): void {
        if (events.length > 0) this.world?.sendInput(events);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const world = this.world;
        return world === undefined ? Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING)) : world.request(request);
    }
}

const NO_VIEWS: readonly ProjectClientView[] = [];

export class ProjectClientViews implements NetworkPlayViews<ProjectClientView> {
    private _views: readonly ProjectClientView[] = NO_VIEWS;
    private _focusRequest: number | undefined;

    public constructor(private readonly backend: RenderBackendKind) {
    }

    public get views(): readonly ProjectClientView[] {
        return this._views;
    }

    public get focusRequest(): number | undefined {
        return this._focusRequest;
    }

    public isOpen(view: ProjectClientView): boolean {
        return this._views.includes(view);
    }

    public open(count: number): readonly ProjectClientView[] {
        this.close();
        this._views = Array.from({length: count}, (_, index) => new ProjectClientView(FIRST_CLIENT + index, this.backend));
        return this._views;
    }

    public focus(client: number): void {
        this._focusRequest = client;
    }

    public focusTaken(client: number): void {
        if (this._focusRequest === client) this._focusRequest = undefined;
    }

    public close(): void {
        for (const view of this._views) view.frames.clear();
        this._views = NO_VIEWS;
        this._focusRequest = undefined;
    }
}
