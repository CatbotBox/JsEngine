import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, NULL_ENTITY, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {
    builtInUiPickerTheme, filteredPickerItems, UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_PICKER_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS,
    UiDock, UiOffset, UiPicker, UiPickerState, UiSize,
} from "@jsengine/engine/ui";
import {CommandRegistry} from "../../model/commandRegistry";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppMenuBarSystem} from "./menuBar";
import {EditorAppCommandPalette} from "./menuComponents";
import {CommandPaletteChoices} from "./paletteChoices";
import {EditorAppCommandPaletteSystem} from "./paletteSystem";

const SCREEN_WIDTH = 100;
const SCREEN_HEIGHT = 30;
const PALETTE_WIDTH = 64;
const SETTLE_STEPS = 3;
const NO_ITEMS = 0;
const SCREEN_CENTRE = 0.5;
const MATCHES_BY_QUERY: readonly (readonly [string, readonly string[]])[] = [
    ["", ["Save", "Select All", "Aspect 16:9", "Aspect 4:3", "Save As…", "Show in Explorer"]],
    ["file save", ["Save", "Save As…"]],
    ["sa", ["Save", "Save As…", "Select All"]],
    ["zzz", []],
];

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function fixtureRegistry(): CommandRegistry {
    const registry = new CommandRegistry();
    registry.addPlanned({id: "file.saveAs", category: "File", label: "Save As…", shortcuts: ["Ctrl+Shift+S"], reason: "later"});
    registry.add({id: "file.save", category: "File", label: "Save", shortcuts: ["Ctrl+S"], run: () => undefined});
    registry.add({id: "edit.selectAll", category: "Edit", label: "Select All", run: () => undefined});
    registry.addPlanned({id: "assets.explorer", category: "Assets", label: "Show in Explorer", reason: "needs the desktop app"});
    registry.addTargeted<string>({id: "assets.rename", category: "Assets", label: "Rename", run: () => undefined});
    registry.addTargeted<string>({id: "view.aspect", category: "Game View", label: "Aspect", labelFor: id => `Aspect ${id}`, choices: () => ["16:9", "4:3"], run: () => undefined});
    return registry;
}

describe("CommandPaletteChoices (registry commands as UiPicker items)", () => {
    test("items carry the category, the shortcut and disabled reason as detail, and list enabled commands first; a command that needs a target is left out", () => {
        const choices = new CommandPaletteChoices(fixtureRegistry());
        const items = choices.refresh();
        expect(items.map(item => [item.group, item.label, item.detail, item.disabled])).toEqual([
            ["File", "Save", "Ctrl+S", false],
            ["Edit", "Select All", "", false],
            ["Game View", "Aspect 16:9", "", false],
            ["Game View", "Aspect 4:3", "", false],
            ["File", "Save As…", "Ctrl+Shift+S  later", true],
            ["Assets", "Show in Explorer", "needs the desktop app", true],
        ]);
    });

    test("typing keeps the matching items, the best match first", () => {
        const choices = new CommandPaletteChoices(fixtureRegistry());
        const items = choices.refresh();
        for (const [query, matches] of MATCHES_BY_QUERY) {
            expect([query, filteredPickerItems(items, query, builtInUiPickerTheme()).map(index => items[index].label)]).toEqual([query, matches]);
        }
    });
});

describe("EditorAppCommandPaletteSystem (Help > Command Palette in the app)", () => {
    let world: World;
    let project: EditorAppProject;
    let palette: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS,
            EditorAppMenuBarSystem, EditorAppCommandPaletteSystem]);
        const camera = world.entityManager.createEntity("camera", [new Camera()]);
        Object.assign(world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        project = world.resources.getOrCreate(EditorAppProject);
        world.entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: editorAppDockLayout()}), new EditorAppDock()]);
        palette = world.entityManager.createEntity("commandPalette", [
            Object.assign(new UiOffset(), {anchorX: SCREEN_CENTRE}), Object.assign(new UiSize(), {widthMode: "fixed", width: PALETTE_WIDTH, heightMode: "fixed", height: 0}),
            new UiPicker(), new EditorAppCommandPalette(),
        ]);
        frame();
    });

    afterEach(() => project.dispose());

    test("the palette command opens the picker over every command; typing and Enter run the first match and close it", () => {
        project.ui.closePanel("console");
        expect(project.commands.help.commandPalette.runAlone()).toBe(true);
        frame();
        const picker = world.entityManager.getComponent<UiPicker>(palette, UiPicker)!;
        expect([world.entityManager.getComponent<UiPickerState>(palette, UiPickerState)!.popup !== NULL_ENTITY, picker.items.length > NO_ITEMS]).toEqual([true, true]);
        frame({type: "text", text: "console"});
        frame(...tap(Key.Enter));
        expect([project.ui.panelOpen("console"), world.entityManager.getComponent<UiPickerState>(palette, UiPickerState)!.popup]).toEqual([true, NULL_ENTITY]);
    });
});
