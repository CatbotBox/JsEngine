import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityCommandBufferSystem, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UiRect, UiScroll, UiText} from "@jsengine/engine/ui";
import {consoleTimeText} from "../../model/consoleLog";
import {EditorAppConsole, EditorAppConsoleRow} from "./components";
import {EditorAppConsoleSystem, MAX_SHOWN_CONSOLE_ROWS} from "./consoleRows";
import {EditorAppProject} from "./editorAppProject";

const LOGGED_MS = 1_700_000_000_000;
const EXTRA_ENTRIES = 5;
const VIEWPORT_HEIGHT = 10;
const CONTENT_HEIGHT = 50;
const GROWN_CONTENT_HEIGHT = 60;
const SCROLLED_UP = 5;

interface ShownRow {
    readonly text: string;
    readonly foreground: TextColor;
}

describe("EditorAppConsoleSystem (the project's console log as rows in the Console panel)", () => {
    let world: World;
    let project: EditorAppProject;
    let consoleEntity: Entity;

    function rows(): ShownRow[] {
        const found: {readonly index: number, readonly row: ShownRow}[] = [];
        new EntityQuery(world, [EditorAppConsoleRow, UiText, Parent]).stream({read: {row: EditorAppConsoleRow, text: UiText, parent: Parent}}).forEach(({row, text, parent}) => {
            expect(parent.entity).toBe(consoleEntity);
            found.push({index: row.index, row: {text: text.text, foreground: text.foreground}});
        });
        return found.sort((a, b) => a.index - b.index).map(entry => entry.row);
    }

    function scroll(): UiScroll {
        return world.entityManager.getComponent<UiScroll>(consoleEntity, UiScroll)!;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [EntityCommandBufferSystem, EditorAppConsoleSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        consoleEntity = world.entityManager.createEntity("console", [new UiScroll(), new EditorAppConsole()]);
        world.entityManager.getComponent<UiRect>(consoleEntity, UiRect)!.height = VIEWPORT_HEIGHT;
    });

    test("entries become rows under the console, oldest first, with their time and their level's colour", () => {
        project.console.receive({kind: "console", level: "log", text: "hello from the game", timeMs: LOGGED_MS});
        project.console.receive({kind: "console", level: "warn", text: "careful", timeMs: LOGGED_MS});
        project.console.receive({kind: "worldStopped", error: "boom"});
        world.step();
        const shown = rows();
        expect(shown.slice(0, 2)).toEqual([
            {text: `${consoleTimeText(LOGGED_MS)} hello from the game`, foreground: TextColor.DEFAULT},
            {text: `${consoleTimeText(LOGGED_MS)} careful`, foreground: TextColor.YELLOW},
        ]);
        expect(shown[2].text.endsWith(" World stopped: boom")).toBe(true);
        expect(shown[2].foreground).toBe(TextColor.BRIGHT_RED);
    });

    test("only the newest entries are shown, and the rows follow the log as it grows", () => {
        for (let index = 0; index < MAX_SHOWN_CONSOLE_ROWS + EXTRA_ENTRIES; index++) project.console.notice("info", `line ${index}`);
        world.step();
        world.step();
        const shown = rows();
        expect(shown.length).toBe(MAX_SHOWN_CONSOLE_ROWS);
        expect(shown[0].text.endsWith(` line ${EXTRA_ENTRIES}`)).toBe(true);
        project.console.notice("error", "newest");
        world.step();
        expect(rows().at(-1)!.text.endsWith(" newest")).toBe(true);
        expect(rows().at(-1)!.foreground).toBe(TextColor.BRIGHT_RED);
    });

    test("the panel keeps the newest row in view unless the user scrolled up, and follows again once back at the bottom", () => {
        scroll().contentHeight = CONTENT_HEIGHT;
        world.step();
        expect(scroll().scrollY).toBe(CONTENT_HEIGHT - VIEWPORT_HEIGHT);
        scroll().scrollY = SCROLLED_UP;
        scroll().contentHeight = GROWN_CONTENT_HEIGHT;
        world.step();
        expect(scroll().scrollY).toBe(SCROLLED_UP);
        scroll().scrollY = GROWN_CONTENT_HEIGHT - VIEWPORT_HEIGHT;
        world.step();
        scroll().contentHeight = CONTENT_HEIGHT + GROWN_CONTENT_HEIGHT;
        world.step();
        expect(scroll().scrollY).toBe(CONTENT_HEIGHT + GROWN_CONTENT_HEIGHT - VIEWPORT_HEIGHT);
    });
});
