import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {commandBufferOf, System} from "../../../engine/core";
import type {Entity, World} from "../../../engine/core";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {Color} from "../../../engine/rendering/color";
import {Camera} from "../../../engine/rendering/camera";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {WorldSpaceRenderBounds} from "../../../engine/rendering/worldSpaceRenderBounds";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {SphereCollider} from "../../../engine/physics/sphereCollider";
import {RenderingSystemGroup} from "../../../engine/rendering/renderingSystemGroup";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import {EditorOnly, parseSceneDocument} from "../../../engine/scene";
import {MemoryPixelPresenter} from "../../../backends/pixels/memoryPixelPresenter";
import {PixelPresenterResource, PixelRenderTargets} from "../../../backends/pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../../../backends/pixels/pixelRenderSystemGroup";
import type {PixelFrame} from "../../../backends/pixels/pixelFrame";
import {UiPixelPassSystem} from "../../../backends/pixels/uiPixelPassSystem";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UiSize} from "../../../engine/ui/node/uiSize";
import type {EditorGameCameraChangedEvent} from "../../editorProtocol";
import {ask, disposeEditorWorlds, editorWorld, failureOf, fieldsOf, framesPass, sleep, waitUntil} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";
import {rayBoxDistance, screenRay} from "../viewMath";
import type {Mat4, Point3} from "../viewMath";

const SCREEN_WIDTH = 20;
const SCREEN_HEIGHT = 10;
const DISABLED = false;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const PROJECTION_DIGITS = 6;
const CAMERA_DISTANCE = 10;
const PRESENTER_WIDTH_PX = 640;
const PRESENTER_HEIGHT_PX = 384;
const RESIZED_WIDTH_PX = 800;
const RESIZED_HEIGHT_PX = 400;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const PIXELS_PER_SCREEN_UNIT_Y = 16;
const RECENT_WALKS = 2;
const ENABLED = true;
const EVENT_DELIVERY_MS = 10;
const HUD_WIDTH = 4;
const HUD_HEIGHT = 2;
const HUD_COLOR = TextColor.RED;
const RED_BYTE = 0;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const RED_SHIFT_BITS = 16;
const GREEN_SHIFT_BITS = 8;

function projectToScreen(m: Mat4, p: Point3): {readonly x: number, readonly y: number, readonly w: number} {
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return {x: x / w, y: y / w, w};
}

class CameraProbeSystem extends System {
    public enabledCameras: Entity[][] = [];
    private cameras = this.createEntityQuery([Camera]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    public onUpdate(): void {
        const enabled: Entity[] = [];
        for (const archetype of this.cameras.archetypes) {
            for (let row = 0; row < archetype.enabledEntityCount; row++) enabled.push(archetype.getEntityAtIndex(row));
        }
        this.enabledCameras.push(enabled);
    }

    public lastEnabled(): readonly Entity[] {
        return this.enabledCameras[this.enabledCameras.length - 1] ?? [];
    }
}

afterEach(disposeEditorWorlds);

function sizedScreen(): ScreenSize {
    const size = new ScreenSize();
    size.x = SCREEN_WIDTH;
    size.y = SCREEN_HEIGHT;
    return size;
}

function bounds(xMin: number, yMin: number, zMin: number, xMax: number, yMax: number, zMax: number): WorldSpaceRenderBounds {
    const box = new WorldSpaceRenderBounds();
    box.xMin = xMin;
    box.yMin = yMin;
    box.zMin = zMin;
    box.xMax = xMax;
    box.yMax = yMax;
    box.zMax = zMax;
    return box;
}

interface Scene2d {
    camera: Entity;
    small: Entity;
    large: Entity;
}

function scene2d(world: World, scene: Scene2d): void {
    const em = world.entityManager;
    world.getOrCreateSystem(CameraProbeSystem);
    scene.camera = em.createEntity("gameCamera", [new Camera(), new LocalPosition(0, 0, 0), new LocalToWorld(), sizedScreen()]);
    scene.small = em.createEntity("small", [new LocalPosition(0, 0, 0), new LocalToWorld(), bounds(-2, -2, 0, 2, 2, 0)]);
    scene.large = em.createEntity("large", [new LocalPosition(0, 0, 1), new LocalToWorld(), bounds(0, 0, 1, 4, 4, 1)]);
    const hidden = em.createEntity("hidden", [new LocalPosition(0, 0, -5), new LocalToWorld(), bounds(-100, -100, -5, 100, 100, -5)]);
    em.setEnabledState(hidden, DISABLED);
}

function probeOf(harnessed: Harnessed): CameraProbeSystem {
    return harnessed.world.getOrCreateSystem(CameraProbeSystem);
}

function rounded(values: readonly number[]): number[] {
    return values.map(value => Number(value.toFixed(PROJECTION_DIGITS)) + 0);
}

describe("editor views", () => {
    test("the scene view's camera is a disabled editor-only camera that requests, listings and saves never see, and the editor sets no render camera override of its own", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        const probe = probeOf(harnessed);
        const entityManager = harnessed.world.entityManager;
        expect(await framesPass(harnessed)).toBe(true);
        const editorCamera = harnessed.service.sceneCamera!;
        expect(editorCamera === undefined || editorCamera === scene.camera).toBe(false);
        expect(entityManager.hasComponent(editorCamera, EditorOnly)).toBe(true);
        expect(entityManager.isEnabled(editorCamera)).toBe(false);
        expect(entityManager.hasComponent(scene.camera, Camera)).toBe(true);
        expect(probe.lastEnabled()).toEqual([scene.camera]);

        const listed = (await ask(harnessed, {op: "listEntities"})).entities;
        expect(listed.some(entity => entity.entity === editorCamera)).toBe(false);
        expect(listed.find(entity => entity.entity === scene.camera)?.componentTypeNames.includes("Camera")).toBe(true);
        expect(await failureOf(ask(harnessed, {op: "getEntity", entity: editorCamera}))).toBe(`Editor request "getEntity" failed: No entity ${editorCamera} in this world`);
        const saved = parseSceneDocument((await ask(harnessed, {op: "saveScene"})).sceneText);
        expect(saved.entities.find(record => record.name === "gameCamera")?.components.Camera).toBeDefined();
        expect(saved.entities.some(record => record.name === "Editor Camera")).toBe(false);

        expect(harnessed.world.resources.tryGet(RenderCameraOverride)).toBeUndefined();
        expect(entityManager.exists(editorCamera)).toBe(true);

        harnessed.service.detach();
        expect(harnessed.world.resources.tryGet(RenderCameraOverride)).toBeUndefined();
        expect(entityManager.exists(editorCamera)).toBe(false);
    });

    test("the scene view's camera, picking and view info stay available while the game plays, and play and stop leave the editor camera alone", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        const probe = probeOf(harnessed);
        expect(await framesPass(harnessed)).toBe(true);
        const editorCamera = harnessed.service.sceneCamera;
        expect((await ask(harnessed, {op: "setMode", mode: "play"})).mode).toBe("play");
        const runsBefore = harnessed.counter.runs;
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.counter.runs).toBeGreaterThan(runsBefore);
        expect(probe.lastEnabled()).toEqual([scene.camera]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).camera.position).toEqual([0, 0, 0]);
        await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [3, 3, 0], rotation: [0, 0, 0, 1]});
        expect((await ask(harnessed, {op: "pickEntities", x: SCREEN_WIDTH / 2, y: SCREEN_HEIGHT / 2, view: "scene"})).entities).toEqual([scene.large]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "game"})).camera.position).toEqual([0, 0, 0]);

        await ask(harnessed, {op: "setMode", mode: "paused"});
        expect((await ask(harnessed, {op: "setMode", mode: "edit"})).mode).toBe("edit");
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.service.sceneCamera).toBe(editorCamera);
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).camera.position).toEqual([3, 3, 0]);
        expect(probe.lastEnabled()).toEqual([scene.camera]);
    });

    test("setEditorCamera moves only the editor camera and getViewInfo reports it", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        const info = await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [5, 1, 0], rotation: [0, 0, 0, 1]});
        expect(info.camera).toEqual({position: [5, 1, 0], rotation: [0, 0, 0, 1]});
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: scene.camera}), "LocalPosition")).toEqual({xyz: [0, 0, 0]});
        expect((await ask(harnessed, {op: "getViewInfo", view: "game"})).camera.position).toEqual([0, 0, 0]);
        expect(await failureOf(ask(harnessed, {op: "setEditorCamera", view: "scene", position: [0, 0, 0], rotation: [0, 0, 0, 1], fieldOfViewDegrees: 60})))
            .toBe('Editor request "setEditorCamera" failed: The editor camera is orthographic (the game camera has no FieldOfView), so it takes no field of view');
    });

    test("2D view info maps world to screen units around the camera, two world units per row, with bounds or a degenerate box per entity", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        await ask(harnessed, {op: "setField", entity: scene.camera, typeName: "LocalPosition", key: "xyz", value: [2, 1, 0]});
        const info = await ask(harnessed, {op: "getViewInfo", view: "game", entities: [scene.small, scene.camera, 999 as Entity]});
        expect([info.projection, info.screenWidth, info.screenHeight]).toEqual(["orthographic", SCREEN_WIDTH, SCREEN_HEIGHT]);
        const projected = projectToScreen(info.worldToScreen as Mat4, [3, 3, 7]);
        expect(rounded([projected.x, projected.y, projected.w])).toEqual([11, 6, 1]);
        expect(info.bounds).toEqual([
            {entity: scene.small, min: [-2, -2, 0], max: [2, 2, 0], pivot: [0, 0, 0], rotation: [0, 0, 0, 1]},
            {entity: scene.camera, min: [2, 1, 0], max: [2, 1, 0], pivot: [2, 1, 0], rotation: [0, 0, 0, 1]},
        ]);
    });

    test("a scene view's frame info reports the editor's selection through the view's own camera, and never makes a camera or answers for a view it does not have", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        const {service} = harnessed;
        expect(await framesPass(harnessed)).toBe(true);
        expect((await ask(harnessed, {op: "setSelection", entities: [scene.small, scene.small, scene.large]})).entities).toEqual([scene.small, scene.large]);
        await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [3, 3, 0], rotation: [0, 0, 0, 1]});
        const info = service.sceneFrameInfo("scene")!;
        expect([info.view, info.camera.position, info.bounds.map(bounds => bounds.entity)]).toEqual(["scene", [3, 3, 0], [scene.small, scene.large]]);
        await ask(harnessed, {op: "destroyEntity", entity: scene.small});
        expect(service.sceneFrameInfo("scene")?.bounds.map(bounds => bounds.entity)).toEqual([scene.large]);
        expect(service.sceneFrameInfo("scene:2")).toBeUndefined();

        const drawnCamera = service.sceneCamera;
        harnessed.world.entityManager.addComponent(scene.camera, new FieldOfView());
        expect([service.sceneFrameInfo("scene")?.projection, service.sceneCamera]).toEqual(["orthographic", drawnCamera]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).projection).toBe("perspective");
        expect(service.sceneCamera === drawnCamera).toBe(false);
        service.detach();
        expect(service.sceneFrameInfo("scene")).toBeUndefined();

        const empty = editorWorld();
        expect(await framesPass(empty)).toBe(true);
        expect([empty.service.sceneFrameInfo("scene"), empty.service.sceneCamera]).toEqual([undefined, undefined]);
    });

    test("a scene view's frame info also carries the bounds of what the others selected, once each and without their colliders, until they select something else", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        const {service} = harnessed;
        expect(await framesPass(harnessed)).toBe(true);
        const framed = (): readonly Entity[] | undefined => service.sceneFrameInfo("scene")?.bounds.map(bounds => bounds.entity);
        await ask(harnessed, {op: "setSelection", entities: [scene.small]});
        expect((await ask(harnessed, {op: "setOthersSelection", entities: [scene.large, scene.small, scene.large]})).entities).toEqual([scene.large, scene.small]);
        expect(framed()).toEqual([scene.small, scene.large]);
        for (const entity of [scene.small, scene.large]) harnessed.world.entityManager.addComponent(entity, new SphereCollider(1));
        expect(service.sceneFrameInfo("scene")?.colliders.map(collider => collider.entity)).toEqual([scene.small]);
        await ask(harnessed, {op: "destroyEntity", entity: scene.large});
        expect(framed()).toEqual([scene.small]);
        await ask(harnessed, {op: "setOthersSelection", entities: []});
        await ask(harnessed, {op: "setSelection", entities: []});
        expect(framed()).toEqual([]);
    });

    test("view info reports each entity's world pivot and world rotation through its parents", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        const quarterTurn: [number, number, number, number] = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
        const parent = await ask(harnessed, {op: "createEntity", name: "parent", components: {LocalPosition: {xyz: [10, 0, 0]}, LocalRotation: {xyzw: quarterTurn}}});
        const child = await ask(harnessed, {op: "createEntity", name: "child", parent: parent.entity, components: {LocalPosition: {xyz: [1, 0, 0]}}});
        const info = await ask(harnessed, {op: "getViewInfo", view: "game", entities: [child.entity]});
        const [placed] = info.bounds;
        expect(rounded(placed.pivot)).toEqual([10, 1, 0]);
        expect(rounded(placed.rotation)).toEqual(rounded(quarterTurn));
    });

    test("view info carries the world collider shapes of the requested entities", async () => {
        const scene = {} as Scene2d;
        let ball = 0 as Entity;
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            ball = world.entityManager.createEntity("ball", [new LocalPosition(4, 1, 0), new LocalToWorld(), new SphereCollider(2)]);
            world.entityManager.createEntity("other ball", [new LocalPosition(), new LocalToWorld(), new SphereCollider(1)]);
        });
        expect(await framesPass(harnessed)).toBe(true);
        const info = await ask(harnessed, {op: "getViewInfo", view: "game", entities: [ball, scene.small]});
        expect(info.colliders).toEqual([{kind: "sphere", entity: ball, trigger: false, center: [4, 1, 0], radius: 2}]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "game"})).colliders).toEqual([]);
    });

    test("2D picking returns the boxes under the point, nearest z then smallest first, skipping disabled entities", async () => {
        const scene = {} as Scene2d;
        const harnessed = editorWorld(world => scene2d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        const centre = {x: SCREEN_WIDTH / 2, y: SCREEN_HEIGHT / 2};
        expect((await ask(harnessed, {op: "pickEntities", x: centre.x + 1, y: centre.y + 1, view: "game"})).entities).toEqual([scene.small, scene.large]);
        expect((await ask(harnessed, {op: "pickEntities", x: centre.x + 3, y: centre.y + 1.5, view: "game"})).entities).toEqual([scene.large]);
        expect((await ask(harnessed, {op: "pickEntities", x: centre.x + 1, y: centre.y + 1.5, view: "game"})).entities).toEqual([scene.large]);
        expect((await ask(harnessed, {op: "pickEntities", x: 0, y: 0, view: "game"})).entities).toEqual([]);
        await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [3, 3, 0], rotation: [0, 0, 0, 1]});
        expect((await ask(harnessed, {op: "pickEntities", x: centre.x, y: centre.y, view: "scene"})).entities).toEqual([scene.large]);
    });
});

interface Scene3d {
    camera: Entity;
    near: Entity;
    far: Entity;
    offAxis: Entity;
}

function scene3d(world: World, scene: Scene3d): void {
    const em = world.entityManager;
    const fieldOfView = new FieldOfView();
    fieldOfView.radians = QUARTER_TURN_RADIANS;
    scene.camera = em.createEntity("gameCamera", [new Camera(), new LocalPosition(0, 0, -CAMERA_DISTANCE), new LocalToWorld(), sizedScreen(), fieldOfView]);
    scene.near = em.createEntity("near", [new LocalPosition(), new LocalToWorld(), bounds(-1, -1, -1, 1, 1, 1)]);
    scene.far = em.createEntity("far", [new LocalPosition(0, 0, 10), new LocalToWorld(), bounds(-3, -3, 7, 3, 3, 13)]);
    scene.offAxis = em.createEntity("offAxis", [new LocalPosition(8, 0, 0), new LocalToWorld(), bounds(7, -1, -1, 9, 1, 1)]);
}

describe("editor 3D views", () => {
    test("3D view info is a perspective projection in screen units", async () => {
        const scene = {} as Scene3d;
        const harnessed = editorWorld(world => scene3d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        const info = await ask(harnessed, {op: "getViewInfo", view: "game"});
        expect(info.projection).toBe("perspective");
        expect(info.camera.fieldOfViewDegrees).toBeCloseTo(90, PROJECTION_DIGITS);
        const matrix = info.worldToScreen as Mat4;
        const centre = projectToScreen(matrix, [0, 0, 0]);
        expect(rounded([centre.x, centre.y, centre.w])).toEqual([10, 5, CAMERA_DISTANCE]);
        const offset = projectToScreen(matrix, [2, 1, 0]);
        expect(rounded([offset.x, offset.y])).toEqual([12, 4.5]);
        const ray = screenRay(cameraMatrixAt(-CAMERA_DISTANCE), QUARTER_TURN_RADIANS, SCREEN_WIDTH, SCREEN_HEIGHT, offset.x, offset.y);
        expect(rayBoxDistance(ray, {min: [1.9, 0.9, -0.1], max: [2.1, 1.1, 0.1]})).toBeDefined();
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).projection).toBe("perspective");
    });

    test("3D picking casts a ray through the point and returns hits nearest first", async () => {
        const scene = {} as Scene3d;
        const harnessed = editorWorld(world => scene3d(world, scene));
        expect(await framesPass(harnessed)).toBe(true);
        const centre = {x: SCREEN_WIDTH / 2, y: SCREEN_HEIGHT / 2};
        expect((await ask(harnessed, {op: "pickEntities", ...centre, view: "game"})).entities).toEqual([scene.near, scene.far]);
        const projected = projectToScreen((await ask(harnessed, {op: "getViewInfo", view: "game"})).worldToScreen as Mat4, [8, 0, 0]);
        expect((await ask(harnessed, {op: "pickEntities", x: projected.x, y: projected.y, view: "game"})).entities).toEqual([scene.offAxis]);
        await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [0, 0, 20], rotation: [0, 1, 0, 0], fieldOfViewDegrees: 90});
        expect((await ask(harnessed, {op: "pickEntities", ...centre, view: "scene"})).entities).toEqual([scene.far, scene.near]);
    });
});

function firstPixelRgb(frame: PixelFrame): Color {
    const rgba = frame.rgba;
    return Color.rgb(rgba[RED_BYTE], rgba[GREEN_BYTE], rgba[BLUE_BYTE]);
}

function screenSizeOf(world: World, camera: Entity): number[] {
    const size = world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
    return [size.x, size.y];
}

describe("editor views on a pixel presenter", () => {
    test("without a scene view presenter the host presenter draws and sizes only the game camera, and scene view info falls back to the game camera's size", async () => {
        const scene = {} as Scene2d;
        const presenter = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(presenter));
            world.getOrCreateSystem(PixelRenderSystemGroup);
        });
        const {world} = harnessed;
        const group = world.tryGetSystem(PixelRenderSystemGroup)!;
        expect(await framesPass(harnessed)).toBe(true);
        expect(group.walkCount).toBeGreaterThan(0);
        presenter.resize(RESIZED_WIDTH_PX, RESIZED_HEIGHT_PX);
        expect(await framesPass(harnessed)).toBe(true);
        const resized = [RESIZED_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X, RESIZED_HEIGHT_PX / PIXELS_PER_SCREEN_UNIT_Y];
        expect(screenSizeOf(world, scene.camera)).toEqual(resized);
        expect(presenter.lastFrame?.widthPx).toBe(RESIZED_WIDTH_PX);
        const editorCamera = harnessed.service.sceneCamera!;
        expect(screenSizeOf(world, editorCamera)).toEqual([SCREEN_WIDTH, SCREEN_HEIGHT]);
        const size = world.entityManager.getComponent<ScreenSize>(editorCamera, ScreenSize)!;
        size.x = 0;
        size.y = 0;
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).screenWidth).toBe(resized[0]);
    });

    test("the scene view keeps drawing when the game has no camera or several, while the game view writes the error or draws nothing", async () => {
        const scene = {} as Scene2d;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const sceneView = new MemoryPixelPresenter({widthPx: RESIZED_WIDTH_PX, heightPx: RESIZED_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(host));
            world.getOrCreateSystem(PixelRenderSystemGroup);
        });
        const {world, service} = harnessed;
        const group = world.tryGetSystem(PixelRenderSystemGroup)!;
        expect(await framesPass(harnessed)).toBe(true);
        service.showSceneView("scene", {kind: "pixels", presenter: sceneView, presentedFrames: () => sceneView.frames.length});
        expect(await framesPass(harnessed)).toBe(true);
        const secondCamera = (await ask(harnessed, {op: "createEntity", name: "secondCamera", components: {Camera: {}}})).entity;
        expect(await framesPass(harnessed)).toBe(true);
        const walksWithTwoCameras = group.walkCount;
        const [hostFrames, sceneFrames] = [host.frames.length, sceneView.frames.length];
        expect(await framesPass(harnessed)).toBe(true);
        const sceneWalks = sceneView.frames.length - sceneFrames;
        expect(group.walkCount - walksWithTwoCameras).toBe(sceneWalks);
        expect(host.frames.length).toBeGreaterThan(hostFrames);

        await ask(harnessed, {op: "destroyEntity", entity: scene.camera});
        await ask(harnessed, {op: "destroyEntity", entity: secondCamera});
        expect(await framesPass(harnessed)).toBe(true);
        const [hostFramesWithoutCamera, sceneFramesWithoutCamera, walksWithoutCamera] = [host.frames.length, sceneView.frames.length, group.walkCount];
        expect(await framesPass(harnessed)).toBe(true);
        expect(host.frames.length).toBe(hostFramesWithoutCamera);
        expect(sceneView.frames.length).toBeGreaterThan(sceneFramesWithoutCamera);
        expect(group.walkCount).toBeGreaterThan(walksWithoutCamera);
    });
});

class WalkedCameraProbeSystem extends System {
    public readonly cameras: Entity[] = [];

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    public onUpdate(): void {
        const override = this.world.resources.tryGet(RenderCameraOverride);
        if (override !== undefined) this.cameras.push(override.camera);
    }

    public recent(): Entity[] {
        return this.cameras.slice(-RECENT_WALKS);
    }
}

describe("editor views with a scene view presenter", () => {
    test("the scene view draws the editor camera into its own presenter while the game camera keeps the host's, in edit and in play, each camera sized by its own presenter", async () => {
        const scene = {} as Scene2d;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const sceneView = new MemoryPixelPresenter({widthPx: RESIZED_WIDTH_PX, heightPx: RESIZED_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(host));
            world.getOrCreateSystem(PixelRenderSystemGroup);
            world.getOrCreateSystem(WalkedCameraProbeSystem);
        });
        const {world, service} = harnessed;
        expect(await framesPass(harnessed)).toBe(true);
        service.showSceneView("scene", {kind: "pixels", presenter: sceneView, presentedFrames: () => sceneView.frames.length});
        expect(world.resources.tryGet(PixelRenderTargets)?.targets.length).toBe(2);
        const hostFrames = host.frames.length;
        expect(await framesPass(harnessed)).toBe(true);
        const editorCamera = service.sceneCamera!;
        const walks = world.getOrCreateSystem(WalkedCameraProbeSystem);
        expect(walks.recent()).toEqual([editorCamera, scene.camera]);
        expect(sceneView.lastFrame?.widthPx).toBe(RESIZED_WIDTH_PX);
        expect(host.frames.length).toBeGreaterThan(hostFrames);
        expect(screenSizeOf(world, editorCamera)).toEqual([RESIZED_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X, RESIZED_HEIGHT_PX / PIXELS_PER_SCREEN_UNIT_Y]);
        expect(screenSizeOf(world, scene.camera)).toEqual([PRESENTER_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X, PRESENTER_HEIGHT_PX / PIXELS_PER_SCREEN_UNIT_Y]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).screenWidth).toBe(RESIZED_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X);
        expect((await ask(harnessed, {op: "getViewInfo", view: "game"})).screenWidth).toBe(PRESENTER_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X);

        await ask(harnessed, {op: "setMode", mode: "play"});
        const sceneFrames = sceneView.frames.length;
        const runsBefore = harnessed.counter.runs;
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.counter.runs).toBeGreaterThan(runsBefore);
        expect(sceneView.frames.length).toBeGreaterThan(sceneFrames);
        expect(walks.recent()).toEqual([editorCamera, scene.camera]);

        service.detach();
        expect(world.resources.tryGet(PixelRenderTargets)).toBeUndefined();
    });

    test("the scene view draws no UI while the game view draws the HUD", async () => {
        const scene = {} as Scene2d;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const sceneView = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(host));
            world.getOrCreateSystem(PixelRenderSystemGroup);
            world.getOrCreateSystem(UiPixelPassSystem);
            const hudSize = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: HUD_WIDTH, height: HUD_HEIGHT});
            world.entityManager.createEntity("hud", [Object.assign(new UiBox(), {background: HUD_COLOR}), hudSize]);
        });
        const {service} = harnessed;
        service.showSceneView("scene", {kind: "pixels", presenter: sceneView, presentedFrames: () => sceneView.frames.length});
        expect(await framesPass(harnessed)).toBe(true);
        const hudRgb = resolveTextColorRgb(HUD_COLOR, DEFAULT_TEXT_BACKGROUND_RGB);
        expect([firstPixelRgb(host.lastFrame!) === hudRgb, firstPixelRgb(sceneView.lastFrame!) === hudRgb]).toEqual([true, false]);
    });
});

describe("editor views before the screen is sized", () => {
    test("picking an unsized 3D view finds nothing instead of matching every box", async () => {
        const scene = {} as Scene3d;
        const harnessed = editorWorld(world => {
            scene3d(world, scene);
            const size = world.entityManager.getComponent<ScreenSize>(scene.camera, ScreenSize)!;
            size.x = 0;
            size.y = 0;
        });
        expect(await framesPass(harnessed)).toBe(true);
        expect((await ask(harnessed, {op: "pickEntities", x: 0, y: 0, view: "game"})).entities).toEqual([]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "game"})).screenWidth).toBe(0);
    });
});

function gameCameraReports(harnessed: Harnessed): boolean[] {
    return harnessed.events
        .filter((event): event is EditorGameCameraChangedEvent => event.kind === "gameCameraChanged")
        .map(event => event.present);
}

function runOneTick(harnessed: Harnessed): void {
    harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

describe("editor game camera reports", () => {
    test("a scene camera still waiting for command buffer playback counts, so a starting game never reports a missing camera", async () => {
        const harnessed = editorWorld(world => {
            const camera = world.entityManager.createEntity("startCamera", [new Camera(), new LocalPosition(0, 0, 0), new LocalToWorld(), sizedScreen()]);
            world.entityManager.setEnabledState(camera, DISABLED);
            commandBufferOf(world).setEnabledState(camera, ENABLED);
        }, {drivenFrames: false});
        runOneTick(harnessed);
        runOneTick(harnessed);
        await sleep(EVENT_DELIVERY_MS);
        expect(gameCameraReports(harnessed)).toEqual([]);
        expect((await ask(harnessed, {op: "setMode", mode: "play"})).mode).toBe("play");
        runOneTick(harnessed);
        await sleep(EVENT_DELIVERY_MS);
        expect(gameCameraReports(harnessed)).toEqual([]);
    });

    test("a world without a game camera reports it only after a completed tick, then once per change; the editor camera never counts", async () => {
        const harnessed = editorWorld(() => undefined, {drivenFrames: false});
        await sleep(EVENT_DELIVERY_MS);
        expect(gameCameraReports(harnessed)).toEqual([]);
        runOneTick(harnessed);
        expect(await waitUntil(() => gameCameraReports(harnessed).length === 1)).toBe(true);
        expect(gameCameraReports(harnessed)).toEqual([false]);

        await ask(harnessed, {op: "setEditorCamera", view: "scene", position: [0, 0, 0], rotation: [0, 0, 0, 1]});
        runOneTick(harnessed);
        runOneTick(harnessed);
        await sleep(EVENT_DELIVERY_MS);
        expect(harnessed.service.sceneCamera).toBeDefined();
        expect(gameCameraReports(harnessed)).toEqual([false]);

        const camera = (await ask(harnessed, {op: "createEntity", name: "camera", components: {Camera: {}}})).entity;
        runOneTick(harnessed);
        expect(await waitUntil(() => gameCameraReports(harnessed).length === 2)).toBe(true);
        await ask(harnessed, {op: "setEnabled", entity: camera, enabled: DISABLED});
        runOneTick(harnessed);
        await ask(harnessed, {op: "destroyEntity", entity: camera});
        runOneTick(harnessed);
        runOneTick(harnessed);
        expect(await waitUntil(() => gameCameraReports(harnessed).length === 3)).toBe(true);
        await sleep(EVENT_DELIVERY_MS);
        expect(gameCameraReports(harnessed)).toEqual([false, true, false]);
    });
});

function cameraMatrixAt(z: number): Mat4 {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1];
}

describe("editor views with several scene views", () => {
    test("each scene view draws its own editor camera into its own presenter, takes its own camera and picks through it, and closing one disposes its camera", async () => {
        const scene = {} as Scene2d;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const first = new MemoryPixelPresenter({widthPx: RESIZED_WIDTH_PX, heightPx: RESIZED_HEIGHT_PX});
        const second = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(host));
            world.getOrCreateSystem(PixelRenderSystemGroup);
            world.getOrCreateSystem(WalkedCameraProbeSystem);
        });
        const {world, service} = harnessed;
        const entityManager = world.entityManager;
        expect(await failureOf(ask(harnessed, {op: "getViewInfo", view: "scene:2"}))).toBe('Editor request "getViewInfo" failed: The editor has no Scene view scene:2');
        service.showSceneView("scene", {kind: "pixels", presenter: first, presentedFrames: () => first.frames.length});
        service.showSceneView("scene:2", {kind: "pixels", presenter: second, presentedFrames: () => second.frames.length});
        expect(world.resources.tryGet(PixelRenderTargets)?.targets.map(target => target.presenter)).toEqual([first, second, host]);
        expect(await framesPass(harnessed)).toBe(true);
        const firstCamera = service.sceneCameraOf("scene")!;
        const secondCamera = service.sceneCameraOf("scene:2")!;
        expect(new Set([firstCamera, secondCamera, scene.camera]).size).toBe(3);
        expect(entityManager.hasComponent(secondCamera, EditorOnly) && !entityManager.isEnabled(secondCamera)).toBe(true);
        expect(world.getOrCreateSystem(WalkedCameraProbeSystem).cameras.slice(-3)).toEqual([firstCamera, secondCamera, scene.camera]);
        expect([first.frames.length > 0, second.frames.length > 0]).toEqual([true, true]);

        await ask(harnessed, {op: "setEditorCamera", view: "scene:2", position: [3, 3, 0], rotation: [0, 0, 0, 1]});
        const [firstInfo, secondInfo] = [await ask(harnessed, {op: "getViewInfo", view: "scene"}), await ask(harnessed, {op: "getViewInfo", view: "scene:2"})];
        expect([firstInfo.camera.position, secondInfo.camera.position]).toEqual([[0, 0, 0], [3, 3, 0]]);
        expect([firstInfo.view, secondInfo.view, secondInfo.sceneViews]).toEqual(["scene", "scene:2", ["scene", "scene:2"]]);
        const presented = secondInfo.presentedFrames ?? 0;
        expect(presented > 0 && presented <= second.frames.length).toBe(true);
        expect(secondInfo.screenWidth).toBe(PRESENTER_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X);
        const centre = {x: secondInfo.screenWidth / 2, y: secondInfo.screenHeight / 2};
        expect((await ask(harnessed, {op: "pickEntities", ...centre, view: "scene:2"})).entities).toEqual([scene.large]);
        expect((await ask(harnessed, {op: "pickEntities", x: firstInfo.screenWidth / 2, y: firstInfo.screenHeight / 2, view: "scene"})).entities).toEqual([scene.small, scene.large]);

        service.closeSceneView("scene:2");
        expect(entityManager.exists(secondCamera)).toBe(false);
        expect(service.sceneCameraOf("scene:2")).toBeUndefined();
        expect(world.resources.tryGet(PixelRenderTargets)?.targets.map(target => target.presenter)).toEqual([first, host]);
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).sceneViews).toEqual(["scene"]);
        expect(await failureOf(ask(harnessed, {op: "setEditorCamera", view: "scene:2", position: [0, 0, 0], rotation: [0, 0, 0, 1]})))
            .toBe('Editor request "setEditorCamera" failed: The editor has no Scene view scene:2');
        const secondFrames = second.frames.length;
        expect(await framesPass(harnessed)).toBe(true);
        expect(second.frames.length).toBe(secondFrames);

        service.closeSceneView("scene");
        expect(entityManager.exists(firstCamera)).toBe(true);
        expect(world.resources.tryGet(PixelRenderTargets)).toBeUndefined();
        expect((await ask(harnessed, {op: "getViewInfo", view: "scene"})).sceneViews).toEqual([]);
    });

    test("a hidden scene view's empty presenter costs no frame while the others keep drawing", async () => {
        const scene = {} as Scene2d;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const shown = new MemoryPixelPresenter({widthPx: RESIZED_WIDTH_PX, heightPx: RESIZED_HEIGHT_PX});
        const hidden = new MemoryPixelPresenter({widthPx: RESIZED_WIDTH_PX, heightPx: RESIZED_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            scene2d(world, scene);
            world.resources.insert(new PixelPresenterResource(host));
            world.getOrCreateSystem(PixelRenderSystemGroup);
        });
        harnessed.service.showSceneView("scene", {kind: "pixels", presenter: shown, presentedFrames: () => shown.frames.length});
        harnessed.service.showSceneView("scene:2", {kind: "pixels", presenter: hidden, presentedFrames: () => hidden.frames.length});
        hidden.resize(0, 0);
        const [shownFrames, hiddenFrames] = [shown.frames.length, hidden.frames.length];
        expect(await framesPass(harnessed)).toBe(true);
        expect(shown.frames.length).toBeGreaterThan(shownFrames);
        expect(hidden.frames.length).toBe(hiddenFrames);
        hidden.resize(RESIZED_WIDTH_PX, RESIZED_HEIGHT_PX);
        expect(await framesPass(harnessed)).toBe(true);
        expect(hidden.frames.length).toBeGreaterThan(hiddenFrames);
    });
});
