import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {System, World} from "../../engine/core";
import type {Entity, SystemCtor} from "../../engine/core";
import {getOwner} from "../../engine/core/ownership";
import {Camera} from "../../engine/rendering/camera";
import {FrameRedraw} from "../../engine/rendering/frameRedraw";
import {MeshRenderSettings} from "../../engine/rendering/3d/meshRenderSettings";
import {RENDER_CAMERA_OVERRIDE_ERROR, RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {TextColor} from "../../engine/rendering/textColor";
import {TextSprite} from "../../engine/rendering/textSprite";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {labelled} from "../../engine/testing/uiTestRig";
import {CellCameraSizingSystem} from "./cellCameraSizingSystem";
import {copyCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize, CellRepaint} from "./cellPresenter";
import {CellPresenterResource, CellRenderTargets} from "./cellPresenterResource";
import {CellRenderSettings} from "./cellRenderSettings";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {TextSpriteCellPassSystem} from "./2d/textSpriteCellPassSystem";
import {MeshCellPassSettings} from "./3d/meshCellPassSettings";
import {screenRows} from "./testing/cellScene";
import {UiCellPassSystem} from "./uiCellPassSystem";

const DISABLED = false;
const TWO_CAMERAS_ERROR = "ERROR: MULTIPLE CAMERA ENTITIES FOUND (2)";

class RecordingPresenter implements CellPresenter {
    public readonly frames: {frame: CellFrame, repaint: CellRepaint}[] = [];
    public readonly calls: string[] = [];
    public readonly resizeListeners = new Set<() => void>();
    private _size: CellPresenterSize;

    public constructor(columns: number, rows: number, reservedRows: number = 0) {
        this._size = {columns, rows, reservedRows};
    }

    public size(): CellPresenterSize {
        return this._size;
    }

    public onResize(listener: () => void): () => void {
        this.resizeListeners.add(listener);
        return () => {
            this.resizeListeners.delete(listener);
        };
    }

    public resize(columns: number, rows: number): void {
        this._size = {columns, rows};
        for (const listener of [...this.resizeListeners]) listener();
    }

    public start(): void {
        this.calls.push("start");
    }

    public stop(): void {
        this.calls.push("stop");
    }

    public dispose(): void {
        this.calls.push("dispose");
    }

    public present(frame: CellFrame, repaint: CellRepaint): void {
        this.frames.push({frame: copyCellFrame(frame), repaint});
    }

    public shownText(): string {
        return screenRows(this.frames.at(-1)!.frame).join("\n").trimEnd();
    }

    public sizesAndRepaints(): unknown[] {
        return this.frames.map(({frame, repaint}) => [frame.width, frame.height, repaint]);
    }
}

class RenderedCameraProbeSystem extends System {
    public readonly cameras: (Entity | undefined)[] = [];

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    onUpdate() {
        this.cameras.push(this.world.resources.tryGet(RenderCameraOverride)?.camera);
    }
}

function rendering(host: RecordingPresenter) {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new CellPresenterResource(host));
    const group = world.getOrCreateSystem(CellRenderSystemGroup), em = world.entityManager, resources = world.resources;
    return {
        world, group, em, resources,
        renderedCameras: () => world.getOrCreateSystem(RenderedCameraProbeSystem).cameras,
        update: () => world.step(),
        camera: () => em.createEntity("camera", [new Camera(), new LocalPosition(), new LocalToWorld()]),
        disabledCamera: () => {
            const camera = em.createEntity("disabled camera", [new Camera(), new LocalToWorld()]);
            em.setEnabledState(camera, DISABLED);
            return camera;
        },
        screenSizeOf: (camera: Entity) => {
            const {x, y} = em.getComponent<ScreenSize>(camera, ScreenSize)!;
            return [x, y];
        },
    };
}

describe("CellPresenterResource", () => {
    test("the render group starts the presenter and counts as a CPU renderer while enabled, and disposes the presenter when destroyed", () => {
        const presenter = new RecordingPresenter(80, 24);
        const {world, group} = rendering(presenter);
        expect([presenter.calls, world.renderers.framesRenderedOnCpu]).toEqual([["start"], true]);
        group.enabled = false;
        expect([presenter.calls, world.renderers.framesRenderedOnCpu]).toEqual([["start", "stop"], false]);
        group.enabled = true;
        group.destroy();
        expect(presenter.calls).toEqual(["start", "stop", "start", "stop", "dispose"]);
    });

    test("world.stop stops and disposes the presenter once and destroys the passes, also after the rendering group was disabled", () => {
        for (const disableRenderingFirst of [false, true]) {
            const presenter = new RecordingPresenter(80, 24);
            const {world, renderedCameras} = rendering(presenter);
            renderedCameras();
            if (disableRenderingFirst) world.tryGetSystem(RenderingSystemGroup)!.enabled = false;
            world.stop();
            expect([presenter.calls, world.hasSystem(RenderedCameraProbeSystem), presenter.resizeListeners.size]).toEqual([["start", "stop", "dispose"], false, 0]);
        }
    });

    test("creating a cell system in a world without a presenter throws, naming the resource", () => {
        const systems: readonly SystemCtor<System>[] = [CellCameraSizingSystem, CellRenderSystemGroup];
        for (const system of systems) {
            expect(() => new World({platform: new MemoryPlatform()}).getOrCreateSystem(system)).toThrow("CellPresenterResource");
        }
    });
});

describe("CellRenderSystemGroup frames", () => {
    test("the first frame is a full repaint in the settings' background style without the reserved rows, and later ones present changes only when something changed or a redraw is requested", () => {
        const presenter = new RecordingPresenter(12, 6, 1);
        const {camera, update, screenSizeOf, resources} = rendering(presenter);
        resources.insert(Object.assign(new CellRenderSettings(), {backgroundGlyph: "·", backgroundGlyphColor: TextColor.BRIGHT_BLACK, backgroundColor: TextColor.rgb(10, 20, 30)}));
        const entity = camera();
        update();
        update();
        expect([presenter.sizesAndRepaints(), screenSizeOf(entity)]).toEqual([[[12, 5, "full"]], [12, 5]]);
        expect(presenter.frames[0].frame.backgroundStyle).toEqual({glyph: 0xB7, foreground: TextColor.BRIGHT_BLACK, background: TextColor.rgb(10, 20, 30)});
        expect(presenter.shownText()).toBe(Array.from({length: 5}, () => "·".repeat(12)).join("\n"));
        resources.getOrCreate(FrameRedraw).request();
        const framesAfterEach = [1, 2].map(() => {
            update();
            return presenter.frames.length;
        });
        expect(framesAfterEach).toEqual([2, 2]);
        resources.remove(CellRenderSettings);
        update();
        expect(presenter.sizesAndRepaints()).toEqual([[12, 5, "full"], [12, 5, "changes"], [12, 5, "changes"]]);
        expect(presenter.frames[2].frame.backgroundStyle).toEqual(CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    });

    test("a screen resized and back again between two frames has lost its picture, so the next frame is a full repaint though its size is the same", () => {
        const presenter = new RecordingPresenter(12, 6), {camera, update} = rendering(presenter);
        camera();
        update();
        presenter.resize(14, 6);
        presenter.resize(12, 6);
        update();
        update();
        expect(presenter.sizesAndRepaints()).toEqual([[12, 6, "full"], [12, 6, "full"]]);
    });

    test("a duplicated camera or an override that names no live camera is written into the frame as text, and the passes are skipped", () => {
        const presenter = new RecordingPresenter(70, 4);
        const {camera, group, resources, em, renderedCameras} = rendering(presenter);
        const rendered = renderedCameras();
        camera();
        camera();
        group.update();
        expect([presenter.shownText(), presenter.sizesAndRepaints().at(-1)]).toEqual([TWO_CAMERAS_ERROR, [70, 4, "full"]]);
        resources.insert(new RenderCameraOverride(em.createEntity("not a camera")));
        group.update();
        expect([presenter.shownText(), presenter.sizesAndRepaints().at(-1), rendered]).toEqual([RENDER_CAMERA_OVERRIDE_ERROR, [70, 4, "full"], []]);
    });

    test("a world that starts with two cameras says so, and draws at the presenter's size once one of them goes", () => {
        const presenter = new RecordingPresenter(70, 4), {camera, update, em, renderedCameras, screenSizeOf} = rendering(presenter), rendered = renderedCameras();
        const kept = camera(), other = camera();
        update();
        update();
        expect([presenter.shownText(), rendered]).toEqual([TWO_CAMERAS_ERROR, []]);
        em.destroyEntity(other);
        update();
        expect([rendered.length, screenSizeOf(kept)]).toEqual([1, [70, 4]]);
    });

    test("nothing renders without a game camera until an override names a camera, which may be disabled and gets the presenter's size as it resizes", () => {
        const presenter = new RecordingPresenter(60, 20);
        const {disabledCamera, update, resources, em, renderedCameras, screenSizeOf} = rendering(presenter);
        const rendered = renderedCameras();
        const camera = disabledCamera(), owner = getOwner(em.world, camera);
        update();
        expect(presenter.frames).toEqual([]);
        resources.insert(new RenderCameraOverride(camera));
        update();
        expect([rendered, screenSizeOf(camera), em.isEnabled(camera), getOwner(em.world, camera) === owner]).toEqual([[camera], [60, 20], false, true]);
        presenter.resize(100, 30);
        update();
        expect([screenSizeOf(camera), presenter.sizesAndRepaints().at(-1)]).toEqual([[100, 30], [100, 30, "full"]]);
    });
});

describe("CellRenderSystemGroup render targets", () => {
    function hostAndScene() {
        const host = new RecordingPresenter(40, 10), scene = new RecordingPresenter(30, 6), rendered = rendering(host);
        return {...rendered, host, scene, gameCamera: rendered.camera(), sceneCamera: rendered.disabledCamera()};
    }

    test("each target renders its own camera into its own presenter at its own size without a structural change, and the host presenter draws only as a listed target", () => {
        const {host, scene, gameCamera, sceneCamera, resources, update, renderedCameras, group, screenSizeOf, world} = hostAndScene();
        const rendered = renderedCameras();
        const owners = [gameCamera, sceneCamera].map(camera => getOwner(world, camera));
        update();
        resources.insert(new CellRenderTargets([{camera: sceneCamera, presenter: scene}, {camera: undefined, presenter: host}]));
        update();
        update();
        expect([rendered, group.walkCount]).toEqual([[undefined, sceneCamera, gameCamera, sceneCamera, gameCamera], 5]);
        expect(scene.sizesAndRepaints()).toEqual([[30, 6, "full"], [30, 6, "changes"]]);
        expect(host.sizesAndRepaints()).toEqual([[40, 10, "full"], [40, 10, "full"], [40, 10, "changes"]]);
        expect([screenSizeOf(sceneCamera), screenSizeOf(gameCamera)]).toEqual([[30, 6], [40, 10]]);
        expect([gameCamera, sceneCamera].map((camera, i) => getOwner(world, camera) === owners[i])).toEqual([true, true]);

        resources.insert(new CellRenderTargets([{camera: sceneCamera, presenter: scene}]));
        update();
        expect([scene.frames.length, host.frames.length]).toEqual([3, 3]);
        resources.remove(CellRenderTargets);
        update();
        expect(resources.tryGet(RenderCameraOverride)).toBeUndefined();
        expect([scene.frames.length, host.sizesAndRepaints().slice(3)]).toEqual([3, [[40, 10, "full"]]]);
    });

    test("a resize re-sizes only its own target's camera, a zero-size target is skipped and keeps its camera's size", () => {
        const {host, scene, gameCamera, sceneCamera, resources, update, screenSizeOf} = hostAndScene();
        resources.insert(new CellRenderTargets([{camera: sceneCamera, presenter: scene}, {camera: undefined, presenter: host}]));
        const sizesAfterResizeTo = (columns: number, rows: number) => {
            scene.resize(columns, rows);
            update();
            return [screenSizeOf(sceneCamera), screenSizeOf(gameCamera)];
        };
        update();
        expect(sizesAfterResizeTo(20, 5)).toEqual([[20, 5], [40, 10]]);
        expect(sizesAfterResizeTo(0, 0)).toEqual([[20, 5], [40, 10]]);
        expect(sizesAfterResizeTo(24, 8)).toEqual([[24, 8], [40, 10]]);
        expect([scene.sizesAndRepaints(), host.frames.length]).toEqual([[[30, 6, "full"], [20, 5, "changes"], [24, 8, "full"]], 4]);
    });

    test("a target without a camera draws nothing, a world camera target among several writes the error, and the render camera override comes back afterwards", () => {
        const host = new RecordingPresenter(70, 4), scene = new RecordingPresenter(30, 6);
        const {camera, em, resources, update, renderedCameras} = rendering(host);
        const rendered = renderedCameras();
        const displaced = resources.insert(new RenderCameraOverride(camera()));
        camera();
        resources.insert(new CellRenderTargets([{camera: em.createEntity("not a camera"), presenter: scene}, {camera: undefined, presenter: host}]));
        update();
        expect([scene.frames, rendered, host.shownText()]).toEqual([[], [], TWO_CAMERAS_ERROR]);
        resources.remove(CellRenderTargets);
        update();
        expect(resources.tryGet(RenderCameraOverride)).toBe(displaced);
    });

    test("a target can leave out the UI or the world while the other targets draw both", () => {
        const {host, scene, sceneCamera, resources, update, em, world} = hostAndScene();
        world.getOrCreateSystem(UiCellPassSystem);
        world.getOrCreateSystem(TextSpriteCellPassSystem);
        em.createEntity("sign", [Object.assign(new TextSprite(), {image: ["SIGNPOST"]}), new LocalPosition(0, 0, 0), new LocalToWorld()]);
        em.createEntity("hud", [labelled("SCORE 7")]);
        em.addComponent(sceneCamera, new LocalPosition());
        const drawnWith = (content: {uiEnabled?: boolean, worldEnabled?: boolean}) => {
            resources.insert(new CellRenderTargets([{camera: sceneCamera, presenter: scene, ...content}, {camera: undefined, presenter: host}]));
            update();
            return [scene, host].map(presenter => ["SIGNPOST", "SCORE 7"].filter(text => presenter.shownText().includes(text)));
        };
        const both = ["SIGNPOST", "SCORE 7"];
        expect(drawnWith({uiEnabled: false})).toEqual([["SIGNPOST"], both]);
        expect(drawnWith({worldEnabled: false})).toEqual([["SCORE 7"], both]);
        expect(drawnWith({})).toEqual([both, both]);
    });
});

describe("MeshCellPassSettings worker count", () => {
    test("auto leaves one core to the main thread up to 7 workers or takes the host's requested count within [0, 15], and an explicit count passes through", () => {
        const cases: readonly (readonly [{hardwareConcurrency?: number, requestedRasterWorkers?: number}, number | "auto", number])[] = [
            [{hardwareConcurrency: 0}, "auto", 0],
            [{hardwareConcurrency: 1}, "auto", 0],
            [{hardwareConcurrency: 4}, "auto", 3],
            [{hardwareConcurrency: 32}, "auto", 7],
            [{hardwareConcurrency: 32, requestedRasterWorkers: 2}, "auto", 2],
            [{hardwareConcurrency: 1, requestedRasterWorkers: 12}, "auto", 12],
            [{requestedRasterWorkers: 64}, "auto", 15],
            [{hardwareConcurrency: 8, requestedRasterWorkers: -3}, "auto", 0],
            [{hardwareConcurrency: 32}, 0, 0],
            [{hardwareConcurrency: 1, requestedRasterWorkers: 9}, 3, 3],
        ];
        for (const [host, workerCount, expected] of cases) {
            const settings = Object.assign(new MeshCellPassSettings(), {workerCount});
            expect(settings.toRasterizerConfig(new MemoryPlatform(host), new MeshRenderSettings()).workerCount).toBe(expected);
        }
    });
});
