import type {PointerButton} from "../../engine/input/pointerButton";
import {UNPARENT_TARGET} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorViewInfo} from "../editorProtocol";
import type {SceneViewId} from "../project/dockPanelIds";
import {unionOfBounds} from "./editorCameraMath";
import type {Vector3} from "./editorCameraMath";
import type {EditorStorage} from "./editorStorage";
import {MAX_SELECTION_BOUNDS} from "./editorWorkspace";
import type {EditorWorkspace} from "./editorWorkspace";
import {isAssetKind, projectFileKind} from "./projectFiles";
import {buildGizmoHandles, gizmoHandleAt, isOverSelection, sameGizmoHandle, selectionRotationOf} from "./sceneGizmos";
import type {SceneGizmoHandle, SceneGizmoMetrics, SceneGizmoState} from "./sceneGizmos";
import {SceneOverlayInfo} from "./sceneOverlayInfo";
import {SceneViewCameraControl} from "./sceneViewCamera";
import {sceneViewCameraText} from "./sceneViewCameras";
import {SceneViewGestures} from "./sceneViewGestures";
import type {OutlinedTiles, SceneViewModifiers} from "./sceneViewGestures";
import type {SceneClick} from "./sceneViewPicking";
import {paintableMapIn} from "./tilePaint";
import {isRotated} from "./transformMath";
import {screenPointOf} from "./viewProjection";
import type {OverlayScale, ScreenPoint} from "./viewProjection";
import {errorText} from "../../engine/debugging/errorText";

export type SceneInfoSource = "frame" | "request";

export interface SceneViewHost {
    readonly view: SceneViewId;
    readonly metrics: SceneGizmoMetrics;
    readonly storage: EditorStorage;

    overlayScale(info: EditorViewInfo): OverlayScale | undefined;

    nowMs(): number;

    cameraChanged?(cameraText: string): void;

    viewAdopted?(info: EditorViewInfo): void;

    infoShown?(source: SceneInfoSource, info: EditorViewInfo): void;
}

export interface SceneOverlayState {
    readonly info: EditorViewInfo;
    readonly scale: OverlayScale;
    readonly handles: readonly SceneGizmoHandle[];
    readonly highlighted: SceneGizmoHandle | undefined;
    readonly outlinedTiles?: OutlinedTiles;
}

export class SceneViewController {
    public readonly camera: SceneViewCameraControl;
    private readonly overlayInfo = new SceneOverlayInfo();
    private readonly gestures: SceneViewGestures;
    private handles: readonly SceneGizmoHandle[] = [];
    private shownSelectionRotated = false;
    private disposed = false;
    private readonly stops: (() => void)[] = [];

    public constructor(private readonly workspace: EditorWorkspace, private readonly host: SceneViewHost) {
        this.camera = new SceneViewCameraControl(workspace, host.view, host.storage, camera => host.cameraChanged?.(sceneViewCameraText(camera)));
        this.gestures = new SceneViewGestures(workspace, {
            metrics: host.metrics,
            info: () => this.info,
            scale: info => host.overlayScale(info),
            handleAt: point => gizmoHandleAt(this.handles, point, host.metrics),
            overSelection: (point, info, scale) => isOverSelection(point, info, scale, workspace.selection, host.metrics),
            gizmo: () => this.gizmoState(),
            camera: this.camera,
            pick: click => this.pick(click),
            active: () => this.active,
        });
        this.stops.push(
            workspace.on("sceneLoaded", () => {
                this.camera.forgetScene();
                this.overlayInfo.forget();
                this.gestures.forgetPicks();
            }),
            workspace.on("selection", () => this.showSelectionRotation()),
            workspace.on("state", () => this.followTiles()),
            workspace.onSceneFrame(host.view, info => this.frameShown(info)),
        );
    }

    public get info(): EditorViewInfo | undefined {
        return this.overlayInfo.info;
    }

    public get shownProblem(): string | undefined {
        const problem = this.overlayInfo.problem;
        return problem !== undefined && this.active && this.overlay() === undefined ? problem : undefined;
    }

    public get active(): boolean {
        return this.workspace.sceneViewShown && !this.workspace.closed;
    }

    public get selectionRotated(): boolean {
        return this.shownSelectionRotated;
    }

    public get capturesKeys(): boolean {
        return this.gestures.capturesKeys;
    }

    public dispose(): void {
        this.disposed = true;
        for (const stop of this.stops.splice(0)) stop();
        this.camera.dispose();
    }

    public resendCamera(): void {
        this.overlayInfo.forget();
        this.camera.resend();
    }

    public tick(elapsedSeconds: number): void {
        if (!this.active) return;
        this.requestInfoWithoutFrames();
        this.gestures.fly(elapsedSeconds);
    }

    public overlay(): SceneOverlayState | undefined {
        const info = this.info;
        const scale = info === undefined || !this.active ? undefined : this.host.overlayScale(info);
        if (info === undefined || scale === undefined) {
            this.handles = [];
            return undefined;
        }
        this.handles = buildGizmoHandles(info, scale, this.gizmoState(), this.host.metrics);
        const highlighted = this.gestures.highlighted;
        return {info, scale, handles: this.handles, highlighted: highlighted === undefined ? undefined : this.handles.find(handle => sameGizmoHandle(handle, highlighted)) ?? highlighted, outlinedTiles: this.gestures.outlinedTiles};
    }

    public pointerDown(point: ScreenPoint, button: PointerButton, modifiers: SceneViewModifiers): void {
        if (this.active) this.gestures.pointerDown(point, button, modifiers);
    }

    public pointerMove(point: ScreenPoint, modifiers: SceneViewModifiers): void {
        this.gestures.pointerMove(point, modifiers);
    }

    public pointerUp(cancelled: boolean): void {
        this.gestures.pointerUp(cancelled);
    }

    public wheel(notches: number): void {
        if (this.active) this.camera.dolly(notches);
    }

    public keyDown(key: string, shift: boolean): boolean {
        return this.gestures.keyDown(key, shift);
    }

    public keyUp(key: string, shift: boolean): void {
        this.gestures.keyUp(key, shift);
    }

    public blur(): void {
        this.gestures.blur();
    }

    public async focusSelection(): Promise<void> {
        const selection = this.workspace.selection;
        if (selection.length === 0 || !this.active) return;
        try {
            const info = await this.workspace.request({op: "getViewInfo", view: this.host.view, entities: selection.slice(0, MAX_SELECTION_BOUNDS)});
            this.adoptView(info);
            const union = unionOfBounds(info.bounds);
            if (union !== undefined) this.camera.focus(union.min, union.max);
        } catch (error) {
            this.workspace.reportError(error);
        }
    }

    public dropPosition(point: ScreenPoint): Vector3 | undefined {
        const info = this.info;
        const scale = info === undefined || !this.active ? undefined : this.host.overlayScale(info);
        return info === undefined || scale === undefined ? undefined : this.camera.pointOnView(info, screenPointOf(scale, point));
    }

    public accepts(path: string): boolean {
        return isAssetKind(projectFileKind(path));
    }

    public dropAsset(path: string, point: ScreenPoint): Promise<void> {
        return this.workspace.instantiateAsset(path, {target: UNPARENT_TARGET, position: this.dropPosition(point)});
    }

    private gizmoState(): SceneGizmoState {
        const workspace = this.workspace;
        return {tool: workspace.tool, selection: workspace.selection, primary: workspace.primary, handleModes: workspace.handleModes};
    }

    private frameShown(info: EditorViewInfo): void {
        if (this.disposed) return;
        this.overlayInfo.frameShown(info, this.host.nowMs());
        this.host.infoShown?.("frame", info);
        this.adoptView(info);
    }

    private requestInfoWithoutFrames(): void {
        const request = this.overlayInfo.startRequest(this.host.nowMs());
        if (request === undefined) return;
        this.workspace.request({op: "getViewInfo", view: this.host.view, entities: [...this.workspace.selection.slice(0, MAX_SELECTION_BOUNDS), ...this.workspace.othersSelections.entities]}).then(info => {
            if (!this.overlayInfo.requestAnswered(request, info) || this.disposed) return;
            this.host.infoShown?.("request", info);
            this.adoptView(info);
        }, error => this.overlayInfo.requestFailed(request, errorText(error), this.host.nowMs()));
    }

    private adoptView(info: EditorViewInfo): void {
        this.host.viewAdopted?.(info);
        this.followTiles();
        this.showSelectionRotation();
        this.camera.adopt(info);
    }

    private followTiles(): void {
        if (this.workspace.tool === "paint") this.workspace.tilePaint.follow(paintableMapIn(this.info, this.workspace.primary));
    }

    private showSelectionRotation(): void {
        const info = this.info;
        const rotated = info !== undefined && isRotated(selectionRotationOf(info, this.gizmoState()));
        if (rotated === this.shownSelectionRotated) return;
        this.shownSelectionRotated = rotated;
        this.workspace.emit("handles");
    }

    private async currentInfo(): Promise<EditorViewInfo | undefined> {
        try {
            const info = await this.workspace.request({op: "getViewInfo", view: this.host.view, entities: this.workspace.selection.slice(0, MAX_SELECTION_BOUNDS)});
            if (!this.disposed) this.adoptView(info);
            return info;
        } catch {
            return this.info;
        }
    }

    private async pick(click: SceneClick): Promise<void> {
        const info = await this.currentInfo();
        const scale = info === undefined || this.disposed ? undefined : this.host.overlayScale(info);
        if (scale === undefined) return;
        const screen = screenPointOf(scale, click.start);
        try {
            const {entities} = await this.workspace.request({op: "pickEntities", x: screen.x, y: screen.y, view: this.host.view});
            this.gestures.picked(entities, click);
        } catch (error) {
            this.workspace.reportError(error);
        }
    }
}
