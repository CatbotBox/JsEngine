import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {UiText} from "@jsengine/engine/ui";
import {EditorAppProjectStatus} from "./components";
import {editedProjectPathOf, EditorAppProjectWorldSystem} from "./projectWorld";
import {MAX_PROJECT_STATUS_LINES, NO_PROJECT_STATUS, ProjectStatusLines} from "./projectStatusLines";

const EXTRA_LINES = 3;

describe("ProjectStatusLines", () => {
    test("joins the lines in order, marks warnings and errors, and keeps only the newest lines", () => {
        const lines = new ProjectStatusLines();
        lines.add("info", "Project: demo/2d");
        lines.add("warn", "slow");
        lines.add("error", "boom");
        expect(lines.text).toBe("Project: demo/2d\nWarning: slow\nError: boom");
        for (let index = 0; index < MAX_PROJECT_STATUS_LINES + EXTRA_LINES; index++) lines.add("info", `line ${index}`);
        const shown = lines.text.split("\n");
        expect(shown.length).toBe(MAX_PROJECT_STATUS_LINES);
        expect(shown[shown.length - 1]).toBe(`line ${MAX_PROJECT_STATUS_LINES + EXTRA_LINES - 1}`);
    });
});

describe("the editor app's project parameter", () => {
    test("is the trimmed project launch parameter, empty when there is none", () => {
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?project=%20demo/2d%20"))).toBe("demo/2d");
        expect(editedProjectPathOf(LaunchParameters.fromQuery("?backend=pixels"))).toBe("");
        expect(editedProjectPathOf(undefined)).toBe("");
    });
});

describe("EditorAppProjectWorldSystem", () => {
    test("without a project the console status says so and nothing else happens", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(LaunchParameters.fromQuery(""));
        const status = world.entityManager.createEntity("status", [new UiText(), new EditorAppProjectStatus()]);
        createSystems(world, [EditorAppProjectWorldSystem]);
        world.step();
        expect(world.entityManager.getComponent<UiText>(status, UiText)!.text).toBe(NO_PROJECT_STATUS);
    });
});
