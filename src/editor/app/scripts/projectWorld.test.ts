import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {DevicePixelRatio, insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {UiWorldView} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {editedProjectPathOf, EditorAppProjectWorldSystem} from "./projectWorld";
import {EditorAppUiDensitySystem} from "./uiDensitySystem";

const FRACTIONAL_PIXEL_RATIO = 1.5;
const ROUNDED_PIXEL_RATIO = 2;
const PROJECT_PIXEL_SCALE = 3;

describe("the editor app's project parameter", () => {
    test("is the trimmed project launch parameter, empty when there is none", () => {
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?project=%20demo/2d%20"))).toBe("demo/2d");
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?backend=pixels"))).toBe("");
        expect(editedProjectPathOf(undefined)).toBe("");
    });
});

describe("EditorAppProjectWorldSystem", () => {
    test("starts no session by itself and leaves the console to the start screen", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(LaunchParameters.fromQuery(""));
        world.entityManager.createEntity("gameView", [new UiWorldView(), new EditorAppGameView()]);
        createSystems(world, [EditorAppProjectWorldSystem]);
        world.step();
        const project = world.resources.get(EditorAppProject);
        expect(project.session).toBeUndefined();
        expect(project.console.log.entries).toEqual([]);
    });

    test("the Game view shows the session's frames, and the session is disposed with the system", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(LaunchParameters.fromQuery(""));
        const view = world.entityManager.createEntity("gameView", [new UiWorldView(), new EditorAppGameView()]);
        createSystems(world, [EditorAppProjectWorldSystem]);
        const session = new FakeProjectWorldSession("cells");
        world.resources.get(EditorAppProject).session = session;
        world.step();
        expect(world.entityManager.getComponent<UiWorldView>(view, UiWorldView)!.source).toBe(session.frames);
        world.stop();
        expect(session.running).toBe(false);
    });

    test("the Game view draws at the project's pixel scale on a dense display, and at the display's rounded ratio while the project sets none", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(LaunchParameters.fromQuery(""));
        world.resources.insert(Object.assign(new DevicePixelRatio(), {ratio: FRACTIONAL_PIXEL_RATIO}));
        insertRenderBackendMarker(world, "pixels");
        const view = world.entityManager.getComponent<UiWorldView>(world.entityManager.createEntity("gameView", [new UiWorldView(), new EditorAppGameView()]), UiWorldView)!;
        createSystems(world, [EditorAppUiDensitySystem, EditorAppProjectWorldSystem]);
        const session = new FakeProjectWorldSession("pixels");
        world.resources.get(EditorAppProject).session = session;
        const scales: number[] = [];
        for (const pixelScale of [undefined, PROJECT_PIXEL_SCALE, undefined]) {
            session.pixelScale = pixelScale;
            world.step();
            scales.push(view.pixelScale);
        }
        expect(scales).toEqual([ROUNDED_PIXEL_RATIO, PROJECT_PIXEL_SCALE, ROUNDED_PIXEL_RATIO]);
        world.stop();
    });
});
