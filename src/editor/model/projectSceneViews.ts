import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {SceneViewId} from "../project/dockPanelIds";
import {ProjectSceneView} from "./projectSceneView";
import type {SceneViewReport} from "./projectSceneView";
import type {ProjectWorldFrames} from "./projectWorldFrames";
import {SceneFrameListeners} from "./sceneFrameListeners";
import type {SceneViewPort} from "./sceneViewLink";

export class ProjectSceneViews {
    public readonly frameInfo = new SceneFrameListeners();
    private readonly views = new Map<SceneViewId, ProjectSceneView>();
    private port: SceneViewPort | undefined;

    public constructor(private readonly backend: RenderBackendKind, private readonly name: () => string, private readonly report: SceneViewReport) {
    }

    public get openViews(): SceneViewId[] {
        return [...this.views.keys()];
    }

    public framesOf(view: SceneViewId): ProjectWorldFrames | undefined {
        return this.views.get(view)?.frames;
    }

    public open(view: SceneViewId): ProjectWorldFrames {
        const existing = this.views.get(view);
        if (existing !== undefined) return existing.frames;
        const opened = this.created(view);
        this.views.set(view, opened);
        opened.attach(this.port);
        return opened.frames;
    }

    public close(view: SceneViewId): void {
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
    }

    private created(view: SceneViewId): ProjectSceneView {
        return new ProjectSceneView(view, this.name(), this.backend, this.report, info => this.frameInfo.deliver(info));
    }
}
