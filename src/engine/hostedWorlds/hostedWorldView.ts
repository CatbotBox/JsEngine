import {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World, WorldStoppedEvent} from "../core/world";
import type {RenderBackendKind} from "../rendering/renderBackend";
import type {RunMode} from "../tasks/runOptions";
import {RunningTasks} from "../tasks/runningTasks";
import {UiFocusable} from "../ui/input/uiFocusable";
import {UiInteractable} from "../ui/input/uiInteractable";
import {UiWorldView} from "../ui/node/uiWorldView";
import {HostedWorldFrames} from "./hostedWorldFrames";
import type {HostedWorldViewSize} from "./hostedWorldFrames";
import {HostedWorldDrawers, HostedWorldRendering} from "./hostedWorldRendering";
import type {HostedWorldBackend, HostedWorldBackendInstaller, HostedWorldBackends, HostedWorldDrawerLoader} from "./hostedWorldRendering";
import {UNLIMITED_FRAMES} from "./hostedWorldTask";
import type {HostedWorldTask} from "./hostedWorldTask";
import {startHostedWorld} from "./startHostedWorld";

export type HostedWorldViewState = "loading" | "running" | "failed" | "closed";

export type HostedWorldEscape = "leavesView" | "forwarded";

export interface HostedWorldViewOptions {
    readonly world: World;
    readonly backends: HostedWorldBackends;
    readonly mode?: RunMode;
    readonly escape?: HostedWorldEscape;
    readonly leastCells?: HostedWorldViewSize;
    readonly drawnBy?: RenderBackendKind;
    readonly pixelSize?: number;
}

interface LoadedRenderer {
    readonly backend: HostedWorldBackend;
    readonly install: HostedWorldBackendInstaller;
}

export const ONE_CHILD_FRAME_PER_FRAME: RunMode = {kind: "synchronous", repeat: "once"};

const FRAMES_TO_SETTLE = 3;
const NO_TIME_MS = 0;
const NO_RENDERING = "this world draws no world views: its render passes have to include the ones of UiWorldView";

function drawerLoaderOf(parent: World, parentKind: RenderBackendKind, kind: RenderBackendKind): HostedWorldDrawerLoader {
    const drawers = parent.resources.tryGet(HostedWorldDrawers);
    const load = drawers?.parentKind === parentKind ? drawers.loaders[kind] : undefined;
    if (load === undefined) throw new Error(`this world renders with ${parentKind} and has no drawer for a hosted world on ${kind}: insert HostedWorldDrawers with one`);
    return load;
}

export class HostedWorldView extends Component {
    public readonly child: World;
    public readonly frames: HostedWorldFrames;
    public readonly escape: HostedWorldEscape;
    private readonly _backends: HostedWorldBackends;
    private readonly _mode: RunMode;
    private readonly _drawnBy: RenderBackendKind | undefined;
    private _state: HostedWorldViewState = "loading";
    private _error: unknown = undefined;
    private _parent: World | undefined;
    private _task: HostedWorldTask | undefined;
    private _childStopped = false;
    private _resting = false;

    public constructor({world, backends, mode = ONE_CHILD_FRAME_PER_FRAME, escape = "leavesView", leastCells, drawnBy, pixelSize}: HostedWorldViewOptions) {
        super();
        this.child = world;
        this.frames = new HostedWorldFrames(leastCells, pixelSize);
        this.escape = escape;
        this._backends = backends;
        this._mode = mode;
        this._drawnBy = drawnBy;
    }

    static addCompanions(entity: Entity, view: HostedWorldView, writer: EntityWriteOptions): void {
        writer.addComponent(entity, Object.assign(new UiWorldView(), {source: view.frames}));
        writer.addComponent(entity, Object.assign(new UiInteractable(), {click: false, press: true, wheel: true}));
        writer.addComponent(entity, new UiFocusable());
    }

    static onAdded(world: World, entity: Entity, view: HostedWorldView): void {
        void view.open(world, entity);
    }

    static onRemoved(world: World, entity: Entity, view: HostedWorldView): void {
        view.close();
        const shown = world.entityManager.getComponent<UiWorldView>(entity, UiWorldView);
        if (shown?.source === view.frames) shown.source = undefined;
    }

    public get state(): HostedWorldViewState {
        return this._state;
    }

    public get error(): unknown {
        return this._error;
    }

    public get lastFrameMs(): number {
        return this._task?.lastFrameMs ?? NO_TIME_MS;
    }

    public get resting(): boolean {
        return this._resting;
    }

    public rest(): void {
        if (this._resting) return;
        this._resting = true;
        this.drawAgain();
    }

    public goOn(): void {
        this._resting = false;
        this._task?.allowFrames(UNLIMITED_FRAMES);
    }

    public drawAgain(): void {
        if (this._resting) this._task?.allowFrames(FRAMES_TO_SETTLE);
    }

    public close(): void {
        if (this._state === "closed") return;
        this._state = "closed";
        this._parent?.onStopped.remove(this.parentStopped);
        this.stopChild(undefined);
        this.frames.close();
    }

    private readonly parentStopped = (): void => this.close();

    private readonly childStopped = ({error}: WorldStoppedEvent): void => {
        this._childStopped = true;
        if (error === undefined) this.close();
        else this.fail(error);
    };

    private async open(parent: World, entity: Entity): Promise<void> {
        this._parent = parent;
        parent.onStopped.add(this.parentStopped);
        this.child.onStopped.add(this.childStopped);
        try {
            const {backend, install} = await this.loadedRenderer(parent);
            if (this._state !== "loading") return;
            this.showOn(parent, entity);
            install(this.child, this.frames, backend.passes);
            await backend.start?.(this.child);
            if (this._state !== "loading") return;
            this._task = startHostedWorld(parent, parent.entityManager, entity, {placement: "sameWorker", world: this.child}, this._mode);
            this._state = "running";
            this.frames.onResize(() => this.drawAgain());
            this.drawAgain();
        } catch (error) {
            if (this._state !== "loading") return;
            this.fail(error);
            console.error(`HostedWorldView on ${entityLabel(parent, entity)} could not start its world`, error);
        }
    }

    private async loadedRenderer(parent: World): Promise<LoadedRenderer> {
        const rendering = parent.resources.tryGet(HostedWorldRendering);
        if (rendering === undefined) throw new Error(NO_RENDERING);
        const parentKind = rendering.kind, kind = this._drawnBy ?? parentKind;
        const load = this._backends[kind];
        if (load === undefined) throw new Error(`the hosted world has no backend for ${kind}, which ${kind === parentKind ? "this world renders with" : "its view is drawn by"}`);
        const loadDrawer = kind === parentKind ? () => rendering.install : drawerLoaderOf(parent, parentKind, kind);
        const [backend, install] = await Promise.all([load(), loadDrawer()]);
        return {backend, install};
    }

    private showOn(parent: World, entity: Entity): void {
        const entityManager = parent.entityManager;
        entityManager.getComponent<UiWorldView>(entity, UiWorldView)!.source = this.frames;
        entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.press = true;
    }

    private fail(error: unknown): void {
        if (this._state === "failed" || this._state === "closed") return;
        this._state = "failed";
        this._error = error;
        this.stopChild(error);
    }

    private stopChild(errorOrNone: unknown): void {
        const failedByItself = this._childStopped && errorOrNone !== undefined;
        if (this._task !== undefined && !failedByItself) this._parent?.resources.tryGet(RunningTasks)?.cancel(this._task);
        if (!this._childStopped) this.child.stop(errorOrNone);
        this.child.onStopped.remove(this.childStopped);
    }
}
