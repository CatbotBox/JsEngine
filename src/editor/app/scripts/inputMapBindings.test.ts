import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {GAMEPAD_SYSTEMS, GamepadAxis, GamepadButton, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {UI_BIND_BUTTON_SYSTEMS, UI_NUMBER_FIELD_SYSTEMS, UI_PICKER_SYSTEMS, UI_TABS_SYSTEMS, UiFocus, UiNumberField, UiTabs, UiText} from "@jsengine/engine/ui";
import type {Entity} from "@jsengine/engine/core";
import {inputMapText} from "../../model/inputMapDraft";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {BIND_BY_PRESSING_PROMPT, BIND_BY_PRESSING_TEXT, PROJECT_SETTINGS_TABS} from "../../model/projectSettingsTexts";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppProjectSettingsSystem} from "./projectSettings";

const INPUT_PATH = "assets/input.asset.json";
const MANIFEST = JSON.stringify({name: "Game", startScene: null, resources: [{type: "InputMap", path: INPUT_PATH}]});
const INPUT_MAP = inputMapText({fields: {actions: []}, actions: [{name: "jump", bindings: [], saved: {}}]});
const CTRL = {...NO_MODIFIERS, ctrl: true};
const PAD = 0;
const FULL = 1;
const PUSHED = -0.9;
const NEW_THRESHOLD = "0.8";
const SCREEN_WIDTH = 200;

interface SavedAction {
    readonly keys: readonly string[];
    readonly chords: readonly object[];
    readonly gamepadButtons: readonly string[];
    readonly gamepadAxes: readonly object[];
}

describe("binding input on the Input Map tab by pressing it", () => {
    let app: DialogTestWorld;
    let files: MemoryProjectTree;

    function inputMapNode(name: string): Entity {
        return app.named(`projectSettings.inputMap.action0${name}`);
    }

    function textOn(name: string): string {
        return app.component(inputMapNode(name), UiText).text;
    }

    async function pressToBind(...events: readonly InputEvent[]): Promise<void> {
        await app.click(inputMapNode("Press"));
        expect(textOn("Press")).toBe(BIND_BY_PRESSING_PROMPT);
        await app.frame(...events);
    }

    async function savedAction(): Promise<SavedAction> {
        await app.frame({type: "keyDown", key: Key.S, repeat: false, ...CTRL}, {type: "keyUp", key: Key.S, ...CTRL});
        await app.settle();
        return JSON.parse(files.text(INPUT_PATH) ?? "{}").fields.actions[0];
    }

    beforeEach(async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [...GAMEPAD_SYSTEMS, ...UI_BIND_BUTTON_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppProjectSettingsSystem], SCREEN_WIDTH);
        files = new MemoryProjectTree();
        await files.write("jsengine.project.json", MANIFEST);
        await files.write(INPUT_PATH, INPUT_MAP);
        await app.openWorkspace(files);
        app.project.commands.file.projectSettings.runAlone();
        await app.settle();
        app.component(app.named("projectSettings.tabs"), UiTabs).active = PROJECT_SETTINGS_TABS.indexOf("inputMap");
        await app.settle();
        await app.frame({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: true});
    });

    afterEach(() => app.dispose());

    test("a combination is bound instead of running its command, and Ctrl+S afterwards saves it", async () => {
        await pressToBind({type: "keyDown", key: Key.S, repeat: false, ...CTRL});
        expect([textOn("Binding0"), textOn("Press"), files.text(INPUT_PATH)]).toEqual(["Ctrl+S ×", BIND_BY_PRESSING_TEXT, INPUT_MAP]);
        expect((await savedAction()).chords).toEqual([{key: "S", ctrl: true, alt: false, shift: false, meta: false}]);
    });

    test("Escape is bound like any other key, and the button keeps the focus for the next one", async () => {
        await pressToBind({type: "keyDown", key: Key.Escape, repeat: false, ...NO_MODIFIERS});
        expect([textOn("Binding0"), app.modalCount]).toEqual(["Escape ×", 1]);
        expect(app.world.resources.get(UiFocus).focused).toBe(inputMapNode("Press"));
        expect((await savedAction()).keys).toEqual(["Escape"]);
    });

    test("a pad button is bound", async () => {
        await pressToBind({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: true, value: FULL});
        expect(textOn("Binding0")).toBe("Pad South ×");
        expect((await savedAction()).gamepadButtons).toEqual(["South"]);
    });

    test("a pushed stick is bound in the direction it was pushed, and how far it must go can be changed", async () => {
        await pressToBind({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftY, value: PUSHED});
        expect([textOn("Binding0"), app.component(inputMapNode("Threshold0"), UiNumberField).value]).toEqual(["Pad LeftY- ×", 0.5]);
        await app.typeAndSubmit(inputMapNode("Threshold0"), NEW_THRESHOLD);
        expect((await savedAction()).gamepadAxes).toEqual([{axis: "LeftY", direction: "Negative", threshold: Number(NEW_THRESHOLD)}]);
    });

    test("a second click stops waiting and binds nothing", async () => {
        await pressToBind();
        await app.click(inputMapNode("Press"));
        expect(textOn("Press")).toBe(BIND_BY_PRESSING_TEXT);
        await app.frame({type: "keyDown", key: Key.A, repeat: false, ...NO_MODIFIERS});
        expect(app.shownTexts().includes("A ×")).toBe(false);
    });
});
