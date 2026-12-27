import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform, MemoryTerminal} from "../../engine/testing/memoryPlatform";
import {createSystems, World} from "../../engine/core";
import {Input, Key, NO_MODIFIERS} from "../../engine/input";
import {Camera} from "../../engine/rendering/camera";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {UiFocus} from "../../engine/ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiTextField} from "../../engine/ui/textField/uiTextField";
import {osc52ClipboardWrite, terminalUiHost} from "./terminalUiHost";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;

describe("terminal UI host", () => {
    test("OSC 52 sets the clipboard selection to the base64 of the text's UTF-8 bytes, ended by BEL", () => {
        expect(osc52ClipboardWrite("hi")).toBe("\x1b]52;c;aGk=\x07");
        expect(osc52ClipboardWrite("é😀")).toBe("\x1b]52;c;w6nwn5iA\x07");
        expect(osc52ClipboardWrite("")).toBe("\x1b]52;c;\x07");
    });

    test("only offers a clipboard, written through OSC 52, and leaves Ctrl+C, Ctrl+X and Ctrl+V to the world", async () => {
        const terminal = new MemoryTerminal();
        const host = terminalUiHost(terminal);
        expect(await host.clipboard!.writeText!("copied")).toBe(true);
        expect([host.clipboard!.nativeEvents, host.clipboard!.setCopyText, host.textInput, host.showsPointerShape]).toEqual([false, undefined, undefined, false]);
        expect(terminal.text()).toBe(osc52ClipboardWrite("copied"));
    });

    test("Ctrl+C in a focused text field copies its selection to the terminal's clipboard", () => {
        const terminal = new MemoryTerminal();
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(terminalUiHost(terminal));
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, UI_INPUT_SYSTEMS);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const textField = new UiTextField();
        textField.text = "pilot";
        const field = entityManager.createEntity("field", [textField]);
        const root = entityManager.createEntity("root", [new UiLayout()]);
        entityManager.addComponent(root, new Children(field));
        entityManager.addComponent(field, new Parent(root));
        world.step();
        world.resources.get(UiFocus).focus(field);
        world.step();
        world.resources.get(Input).enqueue({type: "keyDown", key: Key.C, repeat: false, ...NO_MODIFIERS, ctrl: true});
        world.step();
        expect(terminal.text()).toBe(osc52ClipboardWrite("pilot"));
    });
});
