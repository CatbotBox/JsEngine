import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {FramedViewId} from "../project/dockPanelIds";
import {UI_VIEW_ID} from "../project/dockPanelIds";
import {ProjectSceneView} from "./projectSceneView";
import {GameSizedView} from "./projectUiView";
import type {SceneViewReport} from "./projectSceneView";
import type {ProjectWorldFrames, ProjectWorldSurface} from "./projectWorldFrames";
import {SceneFrameListeners} from "./sceneFrameListeners";
import type {SceneViewPort} from "./sceneViewLink";

export class ProjectSceneViews {
    public readonly frameInfo = new SceneFrameListeners();
    private readonly views = new Map<FramedViewId, ProjectSceneView>();
    private port: SceneViewPort | undefined;
    private uiSizing: GameSizedView | undefined;

    public constructor(private readonly backend: RenderBackendKind, private readonly name: () => string, private readonly report: SceneViewReport) {
    }

    public get openViews(): FramedViewId[] {
        return [...this.views.keys()];
    }

    public framesOf(view: FramedViewId): ProjectWorldFrames | undefined {
        return this.views.get(view)?.frames;
    }

    public open(view: FramedViewId): ProjectWorldFrames {
        const existing = this.views.get(view);
        if (existing !== undefined) return existing.frames;
        const opened = this.created(view);
        this.views.set(view, opened);
        opened.attach(this.port);
        return opened.frames;
    }

    public openUi(game: ProjectWorldFrames): ProjectWorldFrames {
        const existing = this.views.get(UI_VIEW_ID);
        if (existing !== undefined) return existing.frames;
        const sizing = new GameSizedView(game, this.backend);
        const opened = new ProjectSceneView(UI_VIEW_ID, this.name(), this.backend, this.report, info => this.frameInfo.deliver(info), sizing);
        this.uiSizing = sizing;
        this.views.set(UI_VIEW_ID, opened);
        opened.attach(this.port);
        return opened.frames;
    }

    public get uiGameSurface(): ProjectWorldSurface | undefined {
        return this.uiSizing?.gameSurface;
    }

    public close(view: FramedViewId): void {
        if (view === UI_VIEW_ID) this.uiSizing = undefined;
        const closed = this.views.get(view);
        if (closed === undefined) return;
        this.views.delete(view);
        closed.dispose();
    }

    public attach(portOrNone: SceneViewPort | undefined): void {
        this.port = portOrNone;
        for (const view of this.views.values()) view.attach(portOrNone);
    }

    public dispose(): void {
        this.port = undefined;
        for (const view of this.views.values()) view.dispose();
        this.views.clear();
        this.uiSizing = undefined;
    }

    private created(view: FramedViewId): ProjectSceneView {
        return new ProjectSceneView(view, this.name(), this.backend, this.report, info => this.frameInfo.deliver(info));
    }
}
