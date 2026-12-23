import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {DevicePixelRatio, insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {UiWorldView} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectWorldSystem} from "./projectWorld";
import {EditorAppUiDensitySystem} from "./uiDensitySystem";

const FRACTIONAL_PIXEL_RATIO = 1.5;
const ROUNDED_PIXEL_RATIO = 2;
const PROJECT_PIXEL_SCALE = 3;

describe("EditorAppProjectWorldSystem", () => {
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
