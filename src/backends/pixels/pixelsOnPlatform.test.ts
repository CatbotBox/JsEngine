import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {System, World} from "../../engine/core";
import type {Entity, SystemCtor} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {Camera} from "../../engine/rendering/camera";
import {FrameRedraw} from "../../engine/rendering/frameRedraw";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {NO_COVERED_SCREEN_EDGES} from "../../engine/rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import {coveredScreenEdgesOf, ScreenSafeArea} from "../../engine/rendering/screenSafeArea";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {DEFAULT_TEXT_FOREGROUND_RGB} from "../../engine/rendering/textColorPalette";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {PixelCameraSizingSystem} from "./pixelCameraSizingSystem";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {PixelPresenterResource, PixelRenderTargets} from "./pixelPresenterResource";
import {PixelRenderSettings} from "./pixelRenderSettings";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {boundsOf, rgbsIn} from "./testing/pixelFrames";

const DISABLED = false;
const UNIT_HEIGHT_PX = 16;
const NOTCH_LEFT: CoveredScreenEdges = {left: 0.07, top: 0, right: 0.055, bottom: 0.05};
const NOTCH_RIGHT: CoveredScreenEdges = {...NOTCH_LEFT, left: NOTCH_LEFT.right, right: NOTCH_LEFT.left};

class PresentationReportingPresenter extends MemoryPixelPresenter {
    public readonly presentedListeners = new Set<() => void>();

    public onPresented(listener: () => void): () => void {
        this.presentedListeners.add(listener);
        return () => {
            this.presentedListeners.delete(listener);
        };
    }
}

class PhonePresenter extends MemoryPixelPresenter {
    public covered: CoveredScreenEdges | undefined = NOTCH_LEFT;

    public safeArea(): CoveredScreenEdges | undefined {
        return this.covered;
    }

    public cover(covered: CoveredScreenEdges | undefined): void {
        this.covered = covered;
        const {widthPx, heightPx} = this.size();
        this.resize(widthPx, heightPx);
    }
}

class PassProbeSystem extends System {
    public readonly walks: (readonly [camera: Entity | undefined, framebufferWidthPx: number])[] = [];

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    onUpdate() {
        this.walks.push([this.world.resources.tryGet(RenderCameraOverride)?.camera, this.world.resources.get(PixelFramebuffer).widthPx]);
    }
}

function presenterOf(widthPx: number, heightPx: number): MemoryPixelPresenter {
    return new MemoryPixelPresenter({widthPx, heightPx});
}

function rendering(host: MemoryPixelPresenter) {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new PixelPresenterResource(host));
    const group = world.getOrCreateSystem(PixelRenderSystemGroup), em = world.entityManager, resources = world.resources;
    return {
        world, group, em, resources,
        passWalks: () => world.getOrCreateSystem(PassProbeSystem).walks,
        update: () => world.step(),
        camera: () => em.createEntity("camera", [new Camera()]),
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

function showsOnlyACameraError(presenter: MemoryPixelPresenter): boolean {
    const text = boundsOf(presenter.lastFrame!, DEFAULT_TEXT_FOREGROUND_RGB);
    return text.pixels > 0 && text.left === 0 && text.top === 0 && text.bottom <= UNIT_HEIGHT_PX;
}

describe("PixelPresenterResource", () => {
    test("the render group starts the presenter when enabled, stops it when disabled and disposes it when destroyed", () => {
        const presenter = presenterOf(320, 192), {group} = rendering(presenter);
        const calls = () => [presenter.starts, presenter.stops, presenter.disposals];
        expect(calls()).toEqual([1, 0, 0]);
        group.enabled = false;
        expect(calls()).toEqual([1, 1, 0]);
        group.enabled = true;
        group.destroy();
        expect(calls()).toEqual([2, 2, 1]);
    });

    test("world.stop stops and disposes the presenter once and destroys the passes, also after the rendering group was disabled", () => {
        for (const disableRenderingFirst of [false, true]) {
            const presenter = presenterOf(320, 192), {world, passWalks} = rendering(presenter);
            passWalks();
            if (disableRenderingFirst) world.tryGetSystem(RenderingSystemGroup)!.enabled = false;
            world.stop();
            expect([presenter.starts, presenter.stops, presenter.disposals, presenter.resizeListenerCount]).toEqual([1, 1, 1, 0]);
            expect([world.hasSystem(PassProbeSystem), world.hasSystem(PixelCameraSizingSystem)]).toEqual([false, false]);
        }
    });

    test("creating a pixel system in a world without a presenter throws, naming the resource", () => {
        const systems: readonly SystemCtor<System>[] = [PixelCameraSizingSystem, PixelRenderSystemGroup];
        for (const system of systems) expect(() => new World({platform: new MemoryPlatform()}).getOrCreateSystem(system)).toThrow("PixelPresenterResource");
    });
});

describe("PixelRenderSystemGroup frames", () => {
    test("presents a frame at the presenter's size filled with the default background, and again only when asked to redraw or when the settings change", () => {
        const presenter = presenterOf(24, 32), {camera, update, resources} = rendering(presenter);
        const shown = () => {
            update();
            const {widthPx, heightPx, pixelsPerScreenUnitX, pixelsPerScreenUnitY} = presenter.lastFrame!;
            return [presenter.frames.length, pixelsPerScreenUnitX, pixelsPerScreenUnitY, [...rgbsIn(presenter.lastFrame!, 0, 0, widthPx, heightPx)]];
        };
        camera();
        expect([shown(), shown()]).toEqual([[1, 8, 16, [PixelRenderSettings.DEFAULT_BACKGROUND_COLOR]], [1, 8, 16, [PixelRenderSettings.DEFAULT_BACKGROUND_COLOR]]]);
        expect([presenter.lastFrame!.widthPx, presenter.lastFrame!.heightPx]).toEqual([24, 32]);
        resources.getOrCreate(FrameRedraw).request();
        expect([shown()[0], shown()[0]]).toEqual([2, 2]);
        const settings = resources.insert(Object.assign(new PixelRenderSettings(), {backgroundColor: Color.hex("#203040")}));
        expect(shown()).toEqual([3, 8, 16, [Color.hex("#203040")]]);
        for (const [requested, drawn] of [[3.7, 3], [0.5, 1], [Number.NaN, 1]]) {
            settings.pixelsPerScreenUnitX = requested;
            expect(shown().slice(1, 3)).toEqual([drawn, 2 * drawn]);
        }
    });

    test("a surface resized and back again between two frames has lost its picture, so the next frame is presented though its size is the same", () => {
        const presenter = presenterOf(80, 48), {camera, update} = rendering(presenter);
        camera();
        update();
        update();
        expect(presenter.frames.length).toBe(1);
        presenter.resize(96, 48);
        presenter.resize(80, 48);
        update();
        update();
        expect(presenter.frames.map(({widthPx}) => widthPx)).toEqual([80, 80]);
    });

    test("a fitted view picks the largest whole screen unit that shows the fit area, follows resizes and sizes the camera", () => {
        const presenter = presenterOf(200, 120), {camera, update, resources, screenSizeOf} = rendering(presenter);
        const settings = resources.insert(Object.assign(new PixelRenderSettings(), {fitWidthUnits: 40, fitHeightUnits: 20}));
        const entity = camera();
        const screenUnitAndSizeAt = (widthPx: number, heightPx: number) => {
            presenter.resize(widthPx, heightPx);
            update();
            return [presenter.lastFrame!.pixelsPerScreenUnitX, ...screenSizeOf(entity)];
        };
        expect(screenUnitAndSizeAt(200, 120)).toEqual([5, 40, 12]);
        expect(screenUnitAndSizeAt(120, 180)).toEqual([3, 40, 30]);
        expect(screenUnitAndSizeAt(10, 10)).toEqual([1, 10, 5]);
        settings.fitHeightUnits = 0;
        expect(screenUnitAndSizeAt(200, 120)).toEqual([8, 25, 7.5]);
    });

    test("a view fitted to an area shows about as much of the world on a wide, an upright and a small screen", () => {
        const presenter = presenterOf(1920, 1080), {camera, update, resources, screenSizeOf} = rendering(presenter);
        resources.insert(Object.assign(new PixelRenderSettings(), {fitWidthUnits: 40, fitHeightUnits: 20, fitAreaSquareUnits: 3600}));
        const entity = camera();
        const screenUnitAndAreaAt = (widthPx: number, heightPx: number) => {
            presenter.resize(widthPx, heightPx);
            update();
            const [columns, rows] = screenSizeOf(entity);
            return [presenter.lastFrame!.pixelsPerScreenUnitX, Math.round(columns * rows * 2)];
        };
        expect(screenUnitAndAreaAt(1920, 1080)).toEqual([24, 3600]);
        expect(screenUnitAndAreaAt(960, 540)).toEqual([12, 3600]);
        expect(screenUnitAndAreaAt(1170, 2532)).toEqual([28, 3779]);
        expect(screenUnitAndAreaAt(2532, 1170)).toEqual([28, 3779]);
    });

    test("the camera is sized in screen units, fractional when the surface is, and follows resizes, a changed screen unit and a replaced camera", () => {
        const presenter = presenterOf(640, 384), {camera, update, resources, screenSizeOf, em} = rendering(presenter);
        const settings = resources.insert(new PixelRenderSettings());
        let entity = camera();
        const sizeAfter = (change: () => void) => {
            change();
            update();
            return screenSizeOf(entity);
        };
        expect(sizeAfter(() => undefined)).toEqual([80, 24]);
        expect(sizeAfter(() => presenter.resize(644, 392))).toEqual([80.5, 24.5]);
        expect(sizeAfter(() => settings.pixelsPerScreenUnitX = 4)).toEqual([161, 49]);
        expect(sizeAfter(() => {
            em.destroyEntity(entity);
            entity = camera();
        })).toEqual([161, 49]);
    });

    test("a backlogged or zero-size presenter gets no frame, the passes skip and the camera keeps its screen size until it can present again", () => {
        const presenter = presenterOf(640, 384), {camera, update, passWalks, screenSizeOf} = rendering(presenter), walks = passWalks();
        const entity = camera();
        const after = (change: () => void) => {
            change();
            update();
            return [presenter.frames.length, walks.length, ...screenSizeOf(entity)];
        };
        expect(after(() => undefined)).toEqual([1, 1, 80, 24]);
        expect(after(() => presenter.isBacklogged = true)).toEqual([1, 1, 80, 24]);
        expect(after(() => presenter.isBacklogged = false)).toEqual([2, 2, 80, 24]);
        expect(after(() => presenter.resize(0, 384))).toEqual([2, 2, 80, 24]);
        expect(after(() => presenter.resize(0, 0))).toEqual([2, 2, 80, 24]);
        expect(after(() => presenter.resize(320, 160))).toEqual([3, 3, 40, 10]);
    });

    test("nothing renders without a game camera until an override names one, which may be disabled, wins over several game cameras and is sized by the presenter", () => {
        const presenter = presenterOf(640, 384), {camera, disabledCamera, update, resources, passWalks, screenSizeOf} = rendering(presenter), walks = passWalks();
        const override = disabledCamera();
        update();
        expect([presenter.frames.length, walks.length]).toEqual([0, 0]);
        resources.insert(new RenderCameraOverride(override));
        camera();
        camera();
        update();
        expect([presenter.frames.length, walks, screenSizeOf(override)]).toEqual([1, [[override, 640]], [80, 24]]);
        resources.remove(RenderCameraOverride);
        update();
        expect([walks.length, showsOnlyACameraError(presenter)]).toEqual([1, true]);
    });

    test("a world that starts with two cameras says so, and draws at the presenter's size once one of them goes", () => {
        const presenter = presenterOf(640, 384), {camera, em, update, passWalks, screenSizeOf} = rendering(presenter), walks = passWalks();
        const kept = camera(), other = camera();
        update();
        update();
        expect([walks.length, showsOnlyACameraError(presenter)]).toEqual([0, true]);
        em.destroyEntity(other);
        update();
        expect([walks.length, screenSizeOf(kept)]).toEqual([1, [80, 24]]);
    });

    test("an override that names no live camera is written into the frame in the pixel font and skips the passes", () => {
        const presenter = presenterOf(400, 48), {disabledCamera, em, update, resources, passWalks} = rendering(presenter), walks = passWalks();
        const camera = disabledCamera();
        resources.insert(new RenderCameraOverride(camera));
        em.destroyEntity(camera);
        update();
        expect([presenter.frames.length, walks.length, showsOnlyACameraError(presenter)]).toEqual([1, 0, true]);
    });
});

describe("the covered edges of the screen", () => {
    test("follow the host presenter, are drawn anew when only they change, and are gone once it names none", () => {
        const presenter = new PhonePresenter({widthPx: 640, heightPx: 384}), {world, camera, update, screenSizeOf} = rendering(presenter), gameCamera = camera();
        const shown = () => {
            update();
            const {left, top, right, bottom} = world.resources.get(ScreenSafeArea);
            return [{left, top, right, bottom}, screenSizeOf(gameCamera), presenter.frames.length];
        };
        expect(shown()).toEqual([NOTCH_LEFT, [80, 24], 1]);
        presenter.cover(NOTCH_RIGHT);
        expect(shown()).toEqual([NOTCH_RIGHT, [80, 24], 2]);
        presenter.cover(undefined);
        expect(shown()).toEqual([NO_COVERED_SCREEN_EDGES, [80, 24], 3]);
    });

    test("are written only when they change", () => {
        const presenter = new PhonePresenter({widthPx: 640, heightPx: 384}), {world, camera, update} = rendering(presenter);
        camera();
        update();
        const written = coveredScreenEdgesOf(world);
        presenter.cover({...NOTCH_LEFT});
        update();
        presenter.resize(320, 384);
        update();
        expect(coveredScreenEdgesOf(world) === written).toBe(true);
    });

    test("stay none for a presenter that knows of none", () => {
        const {world, camera, update} = rendering(presenterOf(640, 384));
        camera();
        update();
        expect([world.resources.tryGet(ScreenSafeArea), coveredScreenEdgesOf(world)]).toEqual([undefined, NO_COVERED_SCREEN_EDGES]);
    });

    test("are none while the world draws into render targets, and come back with the host's screen", () => {
        const presenter = new PhonePresenter({widthPx: 640, heightPx: 384}), {world, camera, update, resources} = rendering(presenter);
        camera();
        update();
        resources.insert(new PixelRenderTargets([{camera: undefined, presenter}]));
        update();
        expect(coveredScreenEdgesOf(world)).toEqual(NO_COVERED_SCREEN_EDGES);
        resources.remove(PixelRenderTargets);
        update();
        update();
        expect(coveredScreenEdgesOf(world)).toEqual(NOTCH_LEFT);
    });
});

describe("PixelRenderSystemGroup render targets", () => {
    test("each target renders its own camera into its own framebuffer and presenter, sized by it; the host presenter draws only as a listed target", () => {
        const host = presenterOf(640, 384), scene = presenterOf(320, 160), {world, group, camera, disabledCamera, update, resources, passWalks, screenSizeOf} = rendering(host), walks = passWalks();
        const gameCamera = camera(), sceneCamera = disabledCamera();
        resources.insert(new PixelRenderTargets([{camera: sceneCamera, presenter: scene}, {camera: undefined, presenter: host}]));
        update();
        update();
        expect(walks).toEqual([[sceneCamera, 320], [gameCamera, 640], [sceneCamera, 320], [gameCamera, 640]]);
        expect([group.walkCount, scene.frames.length, host.frames.length, scene.lastFrame!.widthPx, host.lastFrame!.widthPx]).toEqual([4, 2, 2, 320, 640]);
        expect([screenSizeOf(sceneCamera), screenSizeOf(gameCamera), PixelPresenterResource.presenterOf(world) === host]).toEqual([[40, 10], [80, 24], true]);
        resources.remove(PixelRenderTargets);
        update();
        expect([resources.tryGet(RenderCameraOverride), scene.frames.length, host.frames.length]).toEqual([undefined, 2, 3]);
    });

    test("a backlogged or zero-size target is skipped without holding up the others, and keeps its camera's size", () => {
        const host = presenterOf(640, 384), scene = presenterOf(320, 160), {camera, disabledCamera, update, resources, screenSizeOf} = rendering(host);
        const gameCamera = camera(), sceneCamera = disabledCamera();
        resources.insert(new PixelRenderTargets([{camera: sceneCamera, presenter: scene}, {camera: undefined, presenter: host}]));
        const after = (change: () => void) => {
            change();
            update();
            return [scene.frames.length, host.frames.length, screenSizeOf(sceneCamera), screenSizeOf(gameCamera)];
        };
        expect(after(() => undefined)).toEqual([1, 1, [40, 10], [80, 24]]);
        expect(after(() => scene.isBacklogged = true)).toEqual([1, 2, [40, 10], [80, 24]]);
        scene.isBacklogged = false;
        host.resize(160, 64);
        expect(after(() => scene.resize(0, 0))).toEqual([1, 3, [40, 10], [20, 4]]);
        expect(after(() => scene.resize(480, 320))).toEqual([2, 4, [60, 20], [20, 4]]);
    });

    test("a target without a camera draws nothing, a world camera target among several writes the error, and a displaced override comes back", () => {
        const host = presenterOf(400, 32), scene = presenterOf(64, 32), {camera, em, update, resources, passWalks} = rendering(host), walks = passWalks();
        camera();
        const displaced = resources.insert(new RenderCameraOverride(camera()));
        resources.insert(new PixelRenderTargets([{camera: em.createEntity("not a camera"), presenter: scene}, {camera: undefined, presenter: host}]));
        update();
        expect([scene.frames.length, host.frames.length, walks.length, showsOnlyACameraError(host)]).toEqual([0, 1, 0, true]);
        resources.remove(PixelRenderTargets);
        update();
        expect(resources.tryGet(RenderCameraOverride)).toBe(displaced);
    });
});

describe("PixelRenderSystemGroup pacing", () => {
    test("a presenter that reports presented frames paces the loop through the world's presenter backlogs while the group is enabled, one that does not leaves it unpaced", () => {
        const presenter = new PresentationReportingPresenter(), {world: {presenterBacklogs}, group} = rendering(presenter);
        let presented = 0;
        presenterBacklogs.onPresented(() => presented++);
        presenter.isBacklogged = true;
        for (const listener of [...presenter.presentedListeners]) listener();
        expect([presenterBacklogs.count, presenterBacklogs.backlogged(), presented]).toEqual([1, true, 1]);
        group.enabled = false;
        expect([presenterBacklogs.count, presenterBacklogs.backlogged(), presenter.presentedListeners.size]).toEqual([0, false, 0]);
        group.enabled = true;
        expect(presenterBacklogs.count).toBe(1);
        group.destroy();
        expect(presenterBacklogs.count).toBe(0);
        expect(rendering(presenterOf(8, 8)).world.presenterBacklogs.count).toBe(0);
    });

    test("each target presenter that reports presentation registers its backlog while it is listed and the group is enabled", () => {
        const host = new PresentationReportingPresenter(), scene = new PresentationReportingPresenter();
        const {world: {presenterBacklogs}, group, camera, disabledCamera, resources, update} = rendering(host);
        camera();
        resources.insert(new PixelRenderTargets([{camera: disabledCamera(), presenter: scene}, {camera: undefined, presenter: host}]));
        update();
        scene.isBacklogged = true;
        expect([presenterBacklogs.count, scene.presentedListeners.size, presenterBacklogs.backlogged()]).toEqual([2, 1, true]);
        group.enabled = false;
        expect([presenterBacklogs.count, scene.presentedListeners.size]).toEqual([0, 0]);
        group.enabled = true;
        expect(presenterBacklogs.count).toBe(2);
        resources.insert(new PixelRenderTargets([{camera: undefined, presenter: host}]));
        update();
        expect([presenterBacklogs.count, scene.presentedListeners.size]).toEqual([1, 0]);
    });
});
