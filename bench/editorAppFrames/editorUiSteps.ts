import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {HALF} from "../../src/engine/math";
import {UiDrawList} from "../../src/engine/ui/node/uiDrawList";
import {UiRect} from "../../src/engine/ui/node/uiRect";
import {UiText} from "../../src/engine/ui/node/uiText";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {CATEGORY_KEY, GRAPH_SETTINGS_TYPE_NAME} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";

export const EDITOR_UI_SIZE = {widthPx: 1600, heightPx: 900};
export const EDITOR_UI_PROJECT = "demo/2d";
export const EDITOR_UI_GRAPH = "blueprints/playerMovement.blueprint.json";
export const EDIT_MENU = "Edit";
export const PROJECT_PANEL_SPOT = {x: 24, y: 40.5};
export const WORKSPACE_STEPS = 4000;
export const SETTLE_STEPS = 200;
export const CARET_STEPS = 50;

const FRAME_GAP_MS = 4;
const MENU_STEPS = 50;
const TEXT_COMPONENTS = {text: UiText, rect: UiRect};

export interface ScreenSpot {
    readonly x: number;
    readonly y: number;
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

export async function stepFor(world: World, steps: number, until: () => boolean = () => false): Promise<void> {
    for (let step = 0; step < steps && !until(); step++) {
        world.step();
        await sleep(FRAME_GAP_MS);
    }
}

export function hasCommand(world: World, kind: number): boolean {
    const list = world.resources.get(UiDrawList);
    for (let command = 0; command < list.count; command++) if (list.kinds[command] === kind) return true;
    return false;
}

export function showsGraphSettings(world: World): boolean {
    return [...world.resources.getOrCreate(EditorAppFieldForms).forms].some(form => form.bindingOf(GRAPH_SETTINGS_TYPE_NAME, CATEGORY_KEY) !== undefined);
}

export function centreOfText(world: World, text: string): ScreenSpot | undefined {
    let centre: ScreenSpot | undefined;
    new EntityQuery(world, [UiText, UiRect]).stream({read: TEXT_COMPONENTS}).consume(({text: shown, rect}) => {
        if (shown.text === text && centre === undefined) centre = {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
    });
    return centre;
}

async function pressAt(world: World, at: ScreenSpot, button: PointerButton): Promise<void> {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "pointerMove", x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerDown", button, x: at.x, y: at.y, ...NO_MODIFIERS});
    input.enqueue({type: "pointerUp", button, x: at.x, y: at.y, ...NO_MODIFIERS});
    await stepFor(world, MENU_STEPS);
}

export function click(world: World, at: ScreenSpot): Promise<void> {
    return pressAt(world, at, PointerButton.Left);
}

export function openContextMenu(world: World, at: ScreenSpot): Promise<void> {
    return pressAt(world, at, PointerButton.Right);
}

export async function pressEscape(world: World): Promise<void> {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "keyDown", key: Key.Escape, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key: Key.Escape, ...NO_MODIFIERS});
    await stepFor(world, MENU_STEPS);
}
