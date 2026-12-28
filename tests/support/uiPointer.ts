import type {DebugWorld, Entity} from "../../src/engine/core";
import {Input, NO_MODIFIERS, PointerButton, PointerKind} from "../../src/engine/input";
import {NOT_IN_TREE, UiRect, UiState, UiText, UiTreeIndex} from "../../src/engine/ui";
import {buttonsIn} from "./uiPanels";
import type {ShownButton} from "./uiPanels";

const HALF = 0.5;
const NEAR_START = 0.1;
const NEAR_END = 0.9;
const NOTHING = "nothing";
const TAPPED_SPOTS: readonly ScreenPoint[] = [{x: HALF, y: HALF}, {x: NEAR_START, y: NEAR_START}, {x: NEAR_END, y: NEAR_START}, {x: NEAR_START, y: NEAR_END}, {x: NEAR_END, y: NEAR_END}];
const SCREEN_CORNER: ScreenPoint = {x: 0, y: 0};

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export function centerOf(world: DebugWorld, entity: Entity): ScreenPoint {
    const rect = world.entityManager.getComponent<UiRect>(entity, UiRect), tree = world.resources.get(UiTreeIndex), node = tree.indexOf(entity);
    if (rect === undefined || node === NOT_IN_TREE) throw new Error(`${world.entityManager.nameOf(entity)} is not laid out`);
    const scale = tree.scaleOf(node);
    return {x: (rect.x + rect.width * HALF) * scale, y: (rect.y + rect.height * HALF) * scale};
}

export function movePointer(world: DebugWorld, point: ScreenPoint, pointerKind?: PointerKind): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerMove", x: point.x, y: point.y, pointerKind, ...NO_MODIFIERS});
}

export function pressPointer(world: DebugWorld, point: ScreenPoint, pointerKind: PointerKind = PointerKind.Mouse): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerDown", button: PointerButton.Left, x: point.x, y: point.y, pointerKind, ...NO_MODIFIERS});
}

export function releasePointer(world: DebugWorld, point: ScreenPoint, pointerKind: PointerKind = PointerKind.Mouse): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerUp", button: PointerButton.Left, x: point.x, y: point.y, pointerKind, ...NO_MODIFIERS});
}

export async function wrongButtonsUnderFinger(world: DebugWorld, panelName: string, step: () => unknown): Promise<string[]> {
    const wrong: string[] = [];
    for (const button of buttonsIn(world, panelName)) {
        for (const {x, y} of TAPPED_SPOTS) {
            pressPointer(world, {x: button.area.x + button.area.width * x, y: button.area.y + button.area.height * y}, PointerKind.Touch);
            await step();
            const pressed = pressedButtons(world, panelName);
            if (pressed.length !== 1 || pressed[0].entity !== button.entity) wrong.push(`${labelOf(world, button)} at ${x},${y} presses ${pressed.map(other => labelOf(world, other)).join(" and ") || NOTHING}`);
            movePointer(world, SCREEN_CORNER, PointerKind.Touch);
            releasePointer(world, SCREEN_CORNER, PointerKind.Touch);
            await step();
        }
    }
    return wrong;
}

function pressedButtons(world: DebugWorld, panelName: string): readonly ShownButton[] {
    return buttonsIn(world, panelName).filter(({entity}) => world.entityManager.getComponent<UiState>(entity, UiState)?.pressed);
}

function labelOf(world: DebugWorld, {entity, name}: ShownButton): string {
    return world.entityManager.getComponent<UiText>(entity, UiText)?.text.trim() || name;
}
