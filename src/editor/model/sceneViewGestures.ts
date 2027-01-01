import type {Entity} from "../../engine/core";
import {PointerButton} from "../../engine/input/pointerButton";
import type {TilePlace} from "../../engine/tileMaps/tileSpans";
import type {EditorTileMapInfo, EditorViewInfo} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import type {SceneGizmoHandle, SceneGizmoMetrics, SceneGizmoState} from "./sceneGizmos";
import {SceneTransformDrag} from "./sceneTransformDrag";
import type {SceneCameraDrag, SceneViewCameraControl} from "./sceneViewCamera";
import {applyScenePick} from "./sceneViewPicking";
import type {SceneClick, ScenePickCycle} from "./sceneViewPicking";
import {snapsThisDrag} from "./snapSteps";
import {paintableMapIn, tilePlaceAt} from "./tilePaint";
import {TileStroke} from "./tileStroke";
import type {OverlayScale, ScreenPoint} from "./viewProjection";

export interface SceneViewModifiers {
    readonly command: boolean;
    readonly shift: boolean;
    readonly alt: boolean;
}

export interface SceneGestureSources {
    readonly metrics: SceneGizmoMetrics;
    readonly camera: SceneViewCameraControl;

    info(): EditorViewInfo | undefined;

    scale(info: EditorViewInfo): OverlayScale | undefined;

    handleAt(point: ScreenPoint): SceneGizmoHandle | undefined;

    overSelection(point: ScreenPoint, info: EditorViewInfo, scale: OverlayScale): boolean;

    gizmo(): SceneGizmoState;

    pick(click: SceneClick): Promise<void>;

    active(): boolean;
}

export interface OutlinedTiles {
    readonly map: EditorTileMapInfo;
    readonly corner: TilePlace;
    readonly opposite: TilePlace;
}

type Gesture =
    | {readonly kind: "tiles", readonly stroke: TileStroke}
    | {readonly kind: "transform", readonly drag: SceneTransformDrag}
    | {readonly kind: "camera", readonly button: PointerButton, mode: SceneCameraDrag, last: ScreenPoint}
    | {readonly kind: "pending", readonly click: SceneClick, readonly overSelection: boolean};

const FLY_KEYS: ReadonlySet<string> = new Set(["w", "a", "s", "d", "q", "e"]);
const HELD = 1;
const RELEASED = 0;
const NOT_OVER_SELECTION = false;

export class SceneViewGestures {
    private gesture: Gesture | undefined;
    private hovered: SceneGizmoHandle | undefined;
    private pickCycle: ScenePickCycle | undefined;
    private readonly flyKeys = new Set<string>();
    private flyFast = false;
    private pointer: ScreenPoint | undefined;

    public constructor(private readonly workspace: EditorWorkspace, private readonly sources: SceneGestureSources) {
    }

    public get capturesKeys(): boolean {
        return this.gesture?.kind === "camera" && this.gesture.button === PointerButton.Right;
    }

    public get busy(): boolean {
        return this.gesture !== undefined;
    }

    public get highlighted(): SceneGizmoHandle | undefined {
        return this.gesture?.kind === "transform" ? this.gesture.drag.handle : this.hovered;
    }

    public get outlinedTiles(): OutlinedTiles | undefined {
        const map = this.paintedMap(), pointer = this.pointer, opposite = map === undefined || pointer === undefined ? undefined : this.placeAt(map, pointer);
        if (map === undefined || opposite === undefined || (this.gesture !== undefined && this.gesture.kind !== "tiles")) return undefined;
        return {map, corner: this.gesture?.stroke.corner ?? opposite, opposite};
    }

    public forgetPicks(): void {
        this.pickCycle = undefined;
    }

    public picked(hits: readonly Entity[], click: SceneClick): void {
        this.pickCycle = applyScenePick(this.workspace, hits, click, this.pickCycle, this.sources.metrics.clickSlop);
    }

    public pointerDown(point: ScreenPoint, button: PointerButton, modifiers: SceneViewModifiers): void {
        this.pointer = point;
        const info = this.sources.info();
        const scale = info === undefined ? undefined : this.sources.scale(info);
        const perspective = this.sources.camera.camera?.kind === "3d";
        if (button === PointerButton.Middle) return this.startCamera(button, "pan", point);
        if (button === PointerButton.Right) return this.startCamera(button, perspective ? "orbit" : "pan", point);
        if (button !== PointerButton.Left) return;
        if (this.workspace.pickingEntity && !modifiers.alt) return this.startPending({start: point, toggle: false, add: false, forEntityPick: true}, NOT_OVER_SELECTION);
        if (modifiers.alt && perspective) return this.startCamera(button, "orbit", point);
        if (this.workspace.tool === "hand") return this.startCamera(button, "pan", point);
        const map = this.paintedMap(), place = map === undefined ? undefined : this.placeAt(map, point);
        if (map !== undefined && place !== undefined) return modifiers.alt ? this.pickUpTile(map, place) : this.startStroke(map, place);
        const handle = this.sources.handleAt(point);
        if (handle !== undefined && info !== undefined && scale !== undefined) return this.startTransform(handle, point, info, scale, modifiers);
        const overSelection = info !== undefined && scale !== undefined && this.sources.overSelection(point, info, scale);
        this.startPending({start: point, toggle: modifiers.command, add: modifiers.shift, forEntityPick: false}, overSelection);
    }

    public pointerMove(point: ScreenPoint, modifiers: SceneViewModifiers): void {
        const gesture = this.gesture;
        this.flyFast = modifiers.shift;
        this.pointer = point;
        if (gesture?.kind === "tiles") {
            const map = this.paintedMap(), place = map?.entity === gesture.stroke.entity ? this.placeAt(map, point) : undefined;
            if (place !== undefined) gesture.stroke.moveTo(place);
            return;
        }
        if (gesture === undefined) {
            if (this.sources.active()) this.hovered = this.workspace.tool === "hand" ? undefined : this.sources.handleAt(point);
            return;
        }
        if (gesture.kind === "transform") {
            gesture.drag.update(point, this.snapping(modifiers));
            return;
        }
        if (gesture.kind === "camera") {
            const info = this.sources.info(), scale = info === undefined ? undefined : this.sources.scale(info);
            const dx = point.x - gesture.last.x, dy = point.y - gesture.last.y;
            gesture.last = point;
            if (info !== undefined && scale !== undefined) this.sources.camera.drag(gesture.mode, dx, dy, info, scale);
            return;
        }
        const start = gesture.click.start;
        if (Math.hypot(point.x - start.x, point.y - start.y) < this.sources.metrics.clickSlop) return;
        if (!gesture.overSelection) {
            this.gesture = undefined;
            return;
        }
        const info = this.sources.info(), scale = info === undefined ? undefined : this.sources.scale(info);
        if (info === undefined || scale === undefined) return;
        this.startTransform({kind: "free"}, start, info, scale, modifiers);
        const started = this.gesture;
        if (started?.kind === "transform") started.drag.update(point, this.snapping(modifiers));
    }

    public pointerUp(cancelled: boolean): void {
        const gesture = this.gesture;
        this.gesture = undefined;
        if (gesture === undefined) return;
        if (gesture.kind === "camera" && gesture.button === PointerButton.Right) this.flyKeys.clear();
        if (gesture.kind === "pending" && !cancelled) void this.sources.pick(gesture.click);
        if (gesture.kind === "transform") gesture.drag.finish();
        if (gesture.kind === "tiles") gesture.stroke.finish(cancelled);
    }

    public keyDown(key: string, shift: boolean): boolean {
        this.flyFast = shift;
        if (!this.capturesKeys || this.sources.camera.camera?.kind !== "3d" || !FLY_KEYS.has(key)) return false;
        this.flyKeys.add(key);
        return true;
    }

    public keyUp(key: string, shift: boolean): void {
        this.flyFast = shift;
        this.flyKeys.delete(key);
    }

    public blur(): void {
        this.flyKeys.clear();
    }

    public fly(elapsedSeconds: number): void {
        const gesture = this.gesture;
        if (this.flyKeys.size === 0 || gesture?.kind !== "camera" || this.sources.camera.camera?.kind !== "3d") return;
        const held = (key: string): number => this.flyKeys.has(key) ? HELD : RELEASED;
        gesture.mode = "look";
        this.sources.camera.fly({right: held("d") - held("a"), up: held("e") - held("q"), forward: held("w") - held("s")}, elapsedSeconds, this.flyFast);
    }

    private snapping(modifiers: SceneViewModifiers): boolean {
        return snapsThisDrag(this.workspace.snapEnabled, modifiers.command);
    }

    private paintedMap(): EditorTileMapInfo | undefined {
        return this.workspace.tool === "paint" ? paintableMapIn(this.sources.info(), this.workspace.primary) : undefined;
    }

    private placeAt(map: EditorTileMapInfo, point: ScreenPoint): TilePlace | undefined {
        const info = this.sources.info(), scale = info === undefined ? undefined : this.sources.scale(info);
        return info === undefined || scale === undefined ? undefined : tilePlaceAt(map, info, scale, point);
    }

    private startStroke({entity}: EditorTileMapInfo, place: TilePlace): void {
        const stroke = TileStroke.begin(this.workspace, entity, place);
        if (stroke !== undefined) this.gesture = {kind: "tiles", stroke};
    }

    private pickUpTile({entity}: EditorTileMapInfo, place: TilePlace): void {
        const {tilePaint} = this.workspace;
        this.workspace.request({op: "getConnectedTiles", entity, ...place}).then(({letter}) => {
            if (tilePaint.tiles.some(tile => tile.letter === letter)) tilePaint.choose(letter);
        }, error => this.workspace.reportError(error));
    }

    private startCamera(button: PointerButton, mode: SceneCameraDrag, point: ScreenPoint): void {
        this.gesture = {kind: "camera", button, mode, last: point};
    }

    private startPending(click: SceneClick, overSelection: boolean): void {
        this.gesture = {kind: "pending", click, overSelection};
    }

    private startTransform(handle: SceneGizmoHandle, start: ScreenPoint, info: EditorViewInfo, scale: OverlayScale, modifiers: SceneViewModifiers): void {
        const drag = SceneTransformDrag.start(this.workspace, {handle, start, info, scale, snapping: this.snapping(modifiers), gizmo: this.sources.gizmo(), handleLength: this.sources.metrics.handleLength}, (failed, error) => {
            if (this.gesture?.kind === "transform" && this.gesture.drag === failed) this.gesture = undefined;
            this.workspace.reportError(error);
        });
        if (drag !== undefined) this.gesture = {kind: "transform", drag};
    }
}
