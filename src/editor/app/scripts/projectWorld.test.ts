import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {UiWorldView} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {editedProjectPathOf, EditorAppProjectWorldSystem} from "./projectWorld";
import {NO_PROJECT_STATUS} from "./projectStatus";

describe("the editor app's project parameter", () => {
    test("is the trimmed project launch parameter, empty when there is none", () => {
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?project=%20demo/2d%20"))).toBe("demo/2d");
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?backend=pixels"))).toBe("");
        expect(editedProjectPathOf(undefined)).toBe("");
    });
});

describe("EditorAppProjectWorldSystem", () => {
    test("without a project the console says so and no session starts", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(LaunchParameters.fromQuery(""));
        world.entityManager.createEntity("gameView", [new UiWorldView(), new EditorAppGameView()]);
        createSystems(world, [EditorAppProjectWorldSystem]);
        world.step();
        const project = world.resources.get(EditorAppProject);
        expect(project.session).toBeUndefined();
        expect(project.console.log.entries.map(entry => [entry.level, entry.text])).toEqual([["info", NO_PROJECT_STATUS]]);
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
});
