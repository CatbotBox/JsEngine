import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {clientViewId, FIRST_CLIENT} from "../project/dockPanelIds";
import type {ClientViewId} from "../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../project/dockPanelTitles";
import {clientSessionLabel} from "./networkPlaySessions";
import type {NetworkPlayViews} from "./networkPlaySessions";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectWorldInput} from "./projectWorldInput";

export interface ProjectClientInputSink {
    sendInput(events: readonly InputEvent[]): void;
}

export function clientGameViewTitle(client: number): string {
    return `${DOCK_PANEL_TITLES.game} (${clientSessionLabel(client)})`;
}

export class ProjectClientView {
    public readonly frames: ProjectWorldFrames;
    public readonly input = new ProjectWorldInput();
    public readonly panel: ClientViewId;
    public readonly title: string;
    private sink: ProjectClientInputSink | undefined;

    public constructor(public readonly client: number, backend: RenderBackendKind) {
        this.frames = new ProjectWorldFrames(backend);
        this.panel = clientViewId(client);
        this.title = clientGameViewTitle(client);
    }

    public attach(sink: ProjectClientInputSink): void {
        this.sink = sink;
        this.input.worldChanged();
    }

    public detach(sink: ProjectClientInputSink): void {
        if (this.sink === sink) this.sink = undefined;
    }

    public sendInput(events: readonly InputEvent[]): void {
        if (events.length > 0) this.sink?.sendInput(events);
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
