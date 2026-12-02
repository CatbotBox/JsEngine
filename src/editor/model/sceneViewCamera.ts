import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import type {EditorViewInfo} from "../editorProtocol";
import type {SceneViewId} from "../project/dockPanelIds";
import {dollyCamera, flyCamera, focusCamera2d, focusOrbitCamera, lookAround, orbitAroundPivot, orbitCameraFromPose, panCamera2d, panOrbitCamera, poseOfOrbitCamera} from "./editorCameraMath";
import type {FlyInput, Vector3} from "./editorCameraMath";
import type {EditorStorage} from "./editorStorage";
import type {EditorWorkspace} from "./editorWorkspace";
import {LatestOnly} from "./latestOnly";
import {SCENE_VIEW_CAMERAS_STORAGE_KEY, sceneViewCameraPose, sceneViewCameraText, storedSceneViewCamera, withoutSceneViewCamera, withSceneViewCamera} from "./sceneViewCameras";
import type {SceneViewCamera} from "./sceneViewCameras";
import {pointOnViewPlane, viewPlaneDelta} from "./viewProjection";
import type {OverlayScale, ScreenPoint, ViewInfoGeometry} from "./viewProjection";

export type SceneCameraDrag = "pan" | "orbit" | "look";

export const DEFAULT_FIELD_OF_VIEW_DEGREES = 60;
export const CAMERA_STORE_DELAY_MS = 250;

export class SceneViewCameraControl {
    private current: SceneViewCamera | undefined;
    private remembered: SceneViewCamera | undefined;
    private storeTimer: ReturnType<typeof setTimeout> | undefined;
    private readonly sender = new LatestOnly();
    private disposed = false;

    public constructor(private readonly workspace: EditorWorkspace, private readonly view: SceneViewId, private readonly storage: EditorStorage, private readonly changed: (camera: SceneViewCamera) => void) {
        this.remembered = storedSceneViewCamera(storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), workspace.scenes.projectKey(), view);
    }

    public get camera(): SceneViewCamera | undefined {
        return this.current;
    }

    public get text(): string | undefined {
        return this.current === undefined ? undefined : sceneViewCameraText(this.current);
    }

    public forgetScene(): void {
        this.current = undefined;
    }

    public forgetStored(): void {
        this.storage.write(SCENE_VIEW_CAMERAS_STORAGE_KEY, withoutSceneViewCamera(this.storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), this.workspace.scenes.projectKey(), this.view));
    }

    public dispose(): void {
        this.disposed = true;
        if (this.storeTimer !== undefined) clearTimeout(this.storeTimer);
        this.storeTimer = undefined;
    }

    public adopt(info: EditorViewInfo): void {
        const wanted = info.projection === "perspective" ? "3d" : "2d";
        if (this.current?.kind === wanted) return;
        if (this.remembered?.kind === wanted) {
            this.change(this.remembered);
            return;
        }
        const pose = {position: info.camera.position, rotation: info.camera.rotation};
        this.current = wanted === "2d"
            ? {kind: "2d", position: pose.position, rotation: pose.rotation}
            : {kind: "3d", orbit: orbitCameraFromPose(pose), fieldOfViewDegrees: info.camera.fieldOfViewDegrees ?? DEFAULT_FIELD_OF_VIEW_DEGREES};
        this.changed(this.current);
    }

    public resend(): void {
        if (this.current !== undefined) this.send();
    }

    public drag(mode: SceneCameraDrag, dx: number, dy: number, info: EditorViewInfo, scale: OverlayScale): void {
        const camera = this.current;
        if (camera === undefined || (dx === 0 && dy === 0)) return;
        if (mode !== "pan") {
            if (camera.kind === "3d") this.change({...camera, orbit: mode === "orbit" ? orbitAroundPivot(camera.orbit, dx, dy) : lookAround(camera.orbit, dx, dy)});
            return;
        }
        const dxUnits = dx / scale.pxPerUnitX, dyUnits = dy / scale.pxPerUnitY;
        if (camera.kind === "2d") {
            this.change({...camera, position: panCamera2d(camera.position, dxUnits, dyUnits * SCREEN_UNIT_HEIGHT_PER_WIDTH)});
            return;
        }
        const geometry: ViewInfoGeometry = {...info, camera: {...poseOfOrbitCamera(camera.orbit), fieldOfViewDegrees: camera.fieldOfViewDegrees}};
        this.change({...camera, orbit: panOrbitCamera(camera.orbit, viewPlaneDelta(geometry, camera.orbit.distance, dxUnits, dyUnits))});
    }

    public dolly(notches: number): void {
        const camera = this.current;
        if (camera?.kind === "3d") this.change({...camera, orbit: dollyCamera(camera.orbit, notches)});
    }

    public fly(input: FlyInput, elapsedSeconds: number, fast: boolean): void {
        const camera = this.current;
        if (camera?.kind === "3d") this.change({...camera, orbit: flyCamera(camera.orbit, input, elapsedSeconds, fast)});
    }

    public focus(min: Vector3, max: Vector3): void {
        const camera = this.current;
        if (camera === undefined) return;
        this.change(camera.kind === "2d" ? {...camera, position: focusCamera2d(camera.position, min, max)} : {...camera, orbit: focusOrbitCamera(camera.orbit, min, max, camera.fieldOfViewDegrees)});
    }

    public pointOnView(info: EditorViewInfo, screen: ScreenPoint): Vector3 | undefined {
        const camera = this.current;
        if (camera === undefined) return undefined;
        const geometry: ViewInfoGeometry = {...info, camera: {...sceneViewCameraPose(camera), fieldOfViewDegrees: camera.kind === "3d" ? camera.fieldOfViewDegrees : undefined}};
        return pointOnViewPlane(geometry, screen, camera.kind === "3d" ? camera.orbit.distance : 0);
    }

    private change(camera: SceneViewCamera): void {
        this.current = camera;
        this.remembered = camera;
        this.changed(camera);
        this.scheduleStore();
        this.send();
    }

    private scheduleStore(): void {
        if (this.storeTimer !== undefined) return;
        this.storeTimer = setTimeout(() => {
            this.storeTimer = undefined;
            const camera = this.remembered;
            if (this.disposed || camera === undefined) return;
            this.storage.write(SCENE_VIEW_CAMERAS_STORAGE_KEY, withSceneViewCamera(this.storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), this.workspace.scenes.projectKey(), this.view, camera));
        }, CAMERA_STORE_DELAY_MS);
    }

    private send(): void {
        this.sender.run(async () => {
            const current = this.current;
            if (current === undefined || this.disposed) return;
            const pose = sceneViewCameraPose(current);
            try {
                await this.workspace.request({op: "setEditorCamera", view: this.view, position: pose.position, rotation: pose.rotation});
            } catch (error) {
                if (!this.disposed) this.workspace.reportError(error);
            }
        });
    }
}
