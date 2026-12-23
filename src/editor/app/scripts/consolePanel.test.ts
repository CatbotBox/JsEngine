import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {selectListRows, UiFocus, UiListSelection, UiRect, UiScroll, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {EDITOR_CONSOLE_LEVELS} from "../../editorProtocol";
import {consoleTimeText} from "../../model/consoleLog";
import {COLLAPSED_STACK_MARKER, EXPANDED_STACK_MARKER} from "../../model/consoleViewState";
import type {StackLine} from "../../model/sourceMaps";
import type {StackMapper} from "../../model/stackMapper";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import {EditorAppConsoleLevelToggle, EditorAppPanel} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import {EditorAppProject} from "./editorAppProject";
import {ConsoleTestWorld} from "./consoleTestHarness";

const LOGGED_MS = 1_700_000_000_000;
const TIME = consoleTimeText(LOGGED_MS);
const BUNDLE_FRAME = "    at tick (http://localhost/__project/p/worker.js:1:20)";
const MAPPED_FRAME = "    at tick (scripts/game.ts:12:3)";
const STACK = `Error: boom\n${BUNDLE_FRAME}`;
const MANY_ENTRIES = 30;
const SCROLLED_TO_TOP = 0;
const FAILED_BLUEPRINT = {graph: "Mover", path: "blueprints/mover.blueprint.json", nodeId: "advance"};

class AnsweringStackMapper implements StackMapper {
    private readonly answers: ((lines: readonly StackLine[]) => void)[] = [];

    public mapStack(stack: string): Promise<readonly StackLine[]> {
        return new Promise(resolve => this.answers.push(resolve)).then(() => stack.split("\n").map(line => line === BUNDLE_FRAME ? {text: MAPPED_FRAME, bundleFrame: line} : {text: line, bundleFrame: undefined}));
    }

    public answerAll(): void {
        for (const answer of this.answers.splice(0)) answer([]);
    }
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("the editor app's Console panel", () => {
    let consoleWorld: ConsoleTestWorld;
    let project: EditorAppProject;

    function frame(...events: readonly InputEvent[]): void {
        const input = consoleWorld.world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        consoleWorld.world.step();
    }

    function component<T extends Component>(entity: Entity, ctor: ComponentCtor<T>): T {
        return consoleWorld.world.entityManager.getComponent<T>(entity, ctor)!;
    }

    function click(entity: Entity): void {
        const rect = component(entity, UiRect);
        const x = rect.x, y = rect.y + rect.height / 2;
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        consoleWorld.settle();
    }

    function pressKey(key: Key): void {
        frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS});
        consoleWorld.settle();
    }

    function texts(): string[] {
        return consoleWorld.shownRows().map(row => row.parts.text);
    }

    function levelToggle(level: string): Entity {
        const entityManager = consoleWorld.world.entityManager;
        const names = ["consoleLevelLog", "consoleLevelInfo", "consoleLevelWarnings", "consoleLevelErrors", "consoleLevelDebug"];
        return names.map(name => consoleWorld.entity(name)).find(entity => entityManager.getComponent<EditorAppConsoleLevelToggle>(entity, EditorAppConsoleLevelToggle)?.level === level)!;
    }

    function log(level: "log" | "info" | "warn" | "error", text: string, stack?: string): void {
        project.console.receive({kind: "console", level, text, timeMs: LOGGED_MS, ...(stack === undefined ? {} : {stack})});
    }

    beforeEach(() => {
        consoleWorld = new ConsoleTestWorld(new MemoryPlatform());
        project = consoleWorld.world.resources.getOrCreate(EditorAppProject);
        consoleWorld.settle();
    });

    test("the scene's header has a toggle for every console level, all shown, labelled with its count", () => {
        log("warn", "careful");
        consoleWorld.settle();
        const labels = EDITOR_CONSOLE_LEVELS.map(level => component(levelToggle(level), UiText).text);
        expect(labels).toEqual(["Log 0", "Info 0", "Warnings 1", "Errors 0", "Debug 0"]);
        expect(EDITOR_CONSOLE_LEVELS.every(level => component(levelToggle(level), UiToggle).on)).toBe(true);
    });

    test("the tab counts the warnings and errors, also those a search hides", () => {
        const panel = Object.assign(new EditorAppPanel(), {panel: "console", title: DOCK_PANEL_TITLES.console});
        consoleWorld.world.entityManager.addComponent(consoleWorld.entity("consolePanel"), panel);
        log("info", "ready");
        consoleWorld.settle();
        expect(panel.title).toBe("Console");
        log("warn", "careful");
        log("error", "broken");
        component(consoleWorld.entity("consoleSearch"), UiTextField).text = "nothing like this";
        consoleWorld.settle();
        expect(panel.title).toBe("Console (2)");
    });

    test("entries become rows: the level's colour, the time, the message, a marker when there is a stack, continuation lines of their own", () => {
        log("log", "hello from the game");
        log("warn", "careful");
        log("error", "boom", STACK);
        log("info", "first line\nsecond line");
        consoleWorld.settle();
        expect(consoleWorld.shownRows().map(row => [row.parts.marker, row.parts.time, row.parts.text, row.parts.count, row.textColor])).toEqual([
            ["", TIME, "hello from the game", "", TextColor.DEFAULT],
            ["", TIME, "careful", "", TextColor.YELLOW],
            [COLLAPSED_STACK_MARKER, TIME, "boom", "", TextColor.BRIGHT_RED],
            ["", TIME, "first line", "", TextColor.BRIGHT_CYAN],
            ["", "", "second line", "", TextColor.BRIGHT_CYAN],
        ]);
    });

    test("activating a row with a stack shows its lines as extra rows, source-mapped once the mapper answers, and activating it again hides them", async () => {
        const mapper = new AnsweringStackMapper();
        project.stackMapper = mapper;
        log("error", "boom", STACK);
        log("log", "after");
        consoleWorld.settle();
        consoleWorld.world.resources.getOrCreate(UiFocus).focus(consoleWorld.list);
        selectListRows(consoleWorld.world, consoleWorld.list, [0]);
        pressKey(Key.Enter);
        expect(texts()).toEqual(["boom", "Error: boom", BUNDLE_FRAME, "after"]);
        expect(consoleWorld.shownRows()[0].parts.marker).toBe(EXPANDED_STACK_MARKER);
        expect(consoleWorld.shownRows()[2].textColor).toBe(TextColor.BRIGHT_BLACK);
        mapper.answerAll();
        await settled();
        consoleWorld.settle();
        expect(texts()).toEqual(["boom", "Error: boom", MAPPED_FRAME, "after"]);
        pressKey(Key.Enter);
        expect(texts()).toEqual(["boom", "after"]);
    });

    test("activating a row from a blueprint's failure opens that blueprint at the failing node instead of showing the stack", () => {
        const revealed: (readonly [string, string | null])[] = [];
        project.blueprints.reveal = (path, nodeId) => {
            revealed.push([path, nodeId]);
        };
        project.console.receive({kind: "console", level: "error", text: "boom", timeMs: LOGGED_MS, stack: STACK, blueprint: FAILED_BLUEPRINT});
        consoleWorld.settle();
        consoleWorld.world.resources.getOrCreate(UiFocus).focus(consoleWorld.list);
        selectListRows(consoleWorld.world, consoleWorld.list, [0]);
        pressKey(Key.Enter);
        expect([revealed, texts()]).toEqual([[[FAILED_BLUEPRINT.path, FAILED_BLUEPRINT.nodeId]], ["boom"]]);
        click(consoleWorld.markerOf(0));
        expect(texts()).toEqual(["boom", "Error: boom", BUNDLE_FRAME]);
    });

    test("a click on a row's marker toggles its stack", () => {
        log("error", "boom", STACK);
        log("log", "after");
        consoleWorld.settle();
        click(consoleWorld.markerOf(0));
        expect(texts()).toEqual(["boom", "Error: boom", BUNDLE_FRAME, "after"]);
        click(consoleWorld.markerOf(0));
        expect(texts()).toEqual(["boom", "after"]);
    });

    test("selected lines stay selected when stack lines appear above them or old entries are dropped", () => {
        log("error", "boom", STACK);
        log("log", "after");
        consoleWorld.settle();
        selectListRows(consoleWorld.world, consoleWorld.list, [1]);
        const panel = consoleWorld.world.resources.getOrCreate(EditorAppConsolePanel);
        panel.view.toggleExpanded(panel.lines[0].row.key);
        consoleWorld.settle();
        const selection = component(consoleWorld.list, UiListSelection);
        expect([selection.selected, selection.cursor]).toEqual([[3], 3]);
        project.console.log.clear();
        log("log", "fresh");
        consoleWorld.settle();
        expect([selection.selected, texts()]).toEqual([[], ["fresh"]]);
    });

    test("level toggles, search, Collapse and Clear filter the rows the way the DOM console does", () => {
        log("log", "loaded scene");
        log("warn", "scene missing camera");
        log("warn", "scene missing camera");
        log("error", "shader failed");
        consoleWorld.settle();
        click(levelToggle("warn"));
        expect(texts()).toEqual(["loaded scene", "shader failed"]);
        click(levelToggle("warn"));
        click(consoleWorld.entity("consoleCollapse"));
        expect(consoleWorld.shownRows().map(row => `${row.parts.text}${row.parts.count}`)).toEqual(["loaded scene", "scene missing camera2", "shader failed"]);
        component(consoleWorld.entity("consoleSearch"), UiTextField).text = "SCENE";
        consoleWorld.settle();
        expect(texts()).toEqual(["loaded scene", "scene missing camera"]);
        expect(component(levelToggle("warn"), UiText).text).toBe("Warnings 2");
        expect(component(levelToggle("error"), UiText).text).toBe("Errors 0");
        click(consoleWorld.entity("consoleClear"));
        expect(texts()).toEqual([]);
        expect(project.console.log.entries.length).toBe(0);
    });

    test("the list follows the newest entry unless the user scrolled up, and follows again once back at the bottom", () => {
        for (let index = 0; index < MANY_ENTRIES; index++) log("log", `line ${index}`);
        consoleWorld.settle();
        const scroll = component(consoleWorld.list, UiScroll);
        const bottom = scroll.scrollY;
        expect(bottom).toBeGreaterThan(SCROLLED_TO_TOP);
        expect(texts().at(-1)).toBe(`line ${MANY_ENTRIES - 1}`);
        scroll.scrollY = SCROLLED_TO_TOP;
        log("log", "while scrolled up");
        consoleWorld.settle();
        expect(scroll.scrollY).toBe(SCROLLED_TO_TOP);
        scroll.scrollY = bottom + 1;
        consoleWorld.settle();
        log("log", "newest");
        consoleWorld.settle();
        expect(texts().at(-1)).toBe("newest");
        expect(scroll.scrollY).toBe(bottom + 2);
    });

    test("entries logged while the panel is hidden are followed to the newest once it is shown and laid out", () => {
        const entityManager = consoleWorld.world.entityManager;
        const panel = consoleWorld.entity("consolePanel");
        entityManager.setEnabledState(panel, false);
        consoleWorld.settle();
        for (let index = 0; index < MANY_ENTRIES; index++) log("log", `line ${index}`);
        consoleWorld.settle();
        entityManager.setEnabledState(panel, true);
        consoleWorld.settle();
        expect(component(consoleWorld.list, UiScroll).scrollY).toBeGreaterThan(SCROLLED_TO_TOP);
        expect(texts().at(-1)).toBe(`line ${MANY_ENTRIES - 1}`);
    });
});
