import {describe, expect, MemoryPlatform, MemoryUiHost, test} from "@jsengine/engine/testing";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import {selectListRows, UiClipboard, UiFocus, UiShortcut, UiTextField} from "@jsengine/engine/ui";
import {consoleTimeText} from "../../model/consoleLog";
import {CONSOLE_COPY_SHORTCUT} from "./consoleCopy";
import {ConsoleTestWorld} from "./consoleTestHarness";
import {EditorAppProject} from "./editorAppProject";

const LOGGED_MS = 1_700_000_000_000;
const TIME = consoleTimeText(LOGGED_MS);
const STACK = "Error: boom\n    at tick (worker.js:1:20)";
const SEARCH_TEXT = "boom";
const NATIVE_CLIPBOARD_EVENTS = true;
const WORLD_CLIPBOARD_KEYS = false;

function consoleWith(host: MemoryUiHost): ConsoleTestWorld {
    const consoleWorld = new ConsoleTestWorld(new MemoryPlatform(), host);
    const project = consoleWorld.world.resources.getOrCreate(EditorAppProject);
    project.console.receive({kind: "console", level: "warn", text: "careful", timeMs: LOGGED_MS});
    project.console.receive({kind: "console", level: "warn", text: "careful", timeMs: LOGGED_MS});
    project.console.receive({kind: "console", level: "error", text: "boom", timeMs: LOGGED_MS, stack: STACK});
    consoleWorld.settle();
    return consoleWorld;
}

function focus(consoleWorld: ConsoleTestWorld, name: string): void {
    consoleWorld.world.resources.getOrCreate(UiFocus).focus(consoleWorld.entity(name));
    consoleWorld.settle();
}

function pressCtrlC(consoleWorld: ConsoleTestWorld): void {
    const input = consoleWorld.world.resources.getOrCreate(Input);
    input.enqueue({type: "keyDown", key: Key.C, repeat: false, ...NO_MODIFIERS, ctrl: true});
    input.enqueue({type: "keyUp", key: Key.C, ...NO_MODIFIERS, ctrl: true});
    consoleWorld.settle();
}

describe("copying Console rows", () => {
    test("the scene binds Ctrl+C on the console list to the copy shortcut", () => {
        const consoleWorld = new ConsoleTestWorld(new MemoryPlatform());
        const shortcut = consoleWorld.world.entityManager.getComponent<UiShortcut>(consoleWorld.list, UiShortcut)!;
        expect([shortcut.chord, shortcut.name]).toEqual(["Ctrl+C", CONSOLE_COPY_SHORTCUT]);
    });

    test("where the world handles clipboard keys, Ctrl+C on the focused list copies its selected rows, one line each, with time and repeat count", () => {
        const host = new MemoryUiHost({nativeClipboardEvents: WORLD_CLIPBOARD_KEYS});
        const consoleWorld = consoleWith(host);
        focus(consoleWorld, "consoleRows");
        pressCtrlC(consoleWorld);
        expect(host.writtenTexts).toEqual([]);
        selectListRows(consoleWorld.world, consoleWorld.list, [0, 1]);
        pressCtrlC(consoleWorld);
        const copied = `${TIME} careful\n${TIME} careful`;
        expect(host.writtenTexts).toEqual([copied]);
        expect(consoleWorld.world.resources.get(UiClipboard).text).toBe(copied);
        expect(host.copyTexts).toEqual([]);
    });

    test("expanded stack lines and collapsed counts are copied as shown", () => {
        const host = new MemoryUiHost({nativeClipboardEvents: WORLD_CLIPBOARD_KEYS});
        const consoleWorld = consoleWith(host);
        consoleWorld.world.resources.getOrCreate(UiFocus).focus(consoleWorld.list);
        consoleWorld.settle();
        selectListRows(consoleWorld.world, consoleWorld.list, [2]);
        const input = consoleWorld.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key: Key.Enter, repeat: false, ...NO_MODIFIERS});
        consoleWorld.settle();
        selectListRows(consoleWorld.world, consoleWorld.list, [2, 3, 4]);
        pressCtrlC(consoleWorld);
        expect(host.writtenTexts).toEqual([`${TIME} boom\n${STACK}`]);
    });

    test("where the page answers copy events, the focused list hands its selection to the host as it changes, and gives it back when focus moves on", () => {
        const host = new MemoryUiHost({nativeClipboardEvents: NATIVE_CLIPBOARD_EVENTS});
        const consoleWorld = consoleWith(host);
        focus(consoleWorld, "consoleRows");
        expect(host.copyTexts).toEqual([""]);
        selectListRows(consoleWorld.world, consoleWorld.list, [2]);
        consoleWorld.settle();
        expect(host.copyTexts).toEqual(["", `${TIME} boom`]);
        pressCtrlC(consoleWorld);
        expect(host.writtenTexts).toEqual([]);
        focus(consoleWorld, "consoleClear");
        expect(host.copyTexts).toEqual(["", `${TIME} boom`, ""]);
        consoleWorld.world.entityManager.getComponent<UiTextField>(consoleWorld.entity("consoleSearch"), UiTextField)!.text = SEARCH_TEXT;
        focus(consoleWorld, "consoleRows");
        focus(consoleWorld, "consoleSearch");
        expect(host.copyTexts.at(-1)).toBe(SEARCH_TEXT);
    });
});
