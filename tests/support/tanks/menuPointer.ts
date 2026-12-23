import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Input, NO_MODIFIERS, PointerButton, PointerKind} from "../../../src/engine/input";
import {NOT_IN_TREE, UiRect, UiTreeIndex} from "../../../src/engine/ui";
import {TanksCoopButton} from "../../../demo/tanks/scripts/ui/coop/coopComponents";
import type {TanksCoopAction} from "../../../demo/tanks/scripts/ui/coop/coopComponents";
import {TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import type {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const HALF = 0.5;

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export function menuButtonOf(world: DebugWorld, action: TanksMenuAction): Entity {
    let found: Entity | undefined;
    const query = new EntityQuery(world, [TanksMenuButton]);
    query.stream({read: {button: TanksMenuButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found ??= entity;
    });
    query.dispose();
    if (found === undefined) throw new Error(`no menu button shows for "${action}"`);
    return found;
}

export function coopButtonOf(world: DebugWorld, action: TanksCoopAction): Entity {
    let found: Entity | undefined;
    const query = new EntityQuery(world, [TanksCoopButton]);
    query.stream({read: {button: TanksCoopButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found = entity;
    });
    query.dispose();
    if (found === undefined) throw new Error(`no co-op button shows for "${action}"`);
    return found;
}

export function centerOf(world: DebugWorld, entity: Entity): ScreenPoint {
    const rect = world.entityManager.getComponent<UiRect>(entity, UiRect), tree = world.resources.get(UiTreeIndex), node = tree.indexOf(entity);
    if (rect === undefined || node === NOT_IN_TREE) throw new Error(`${world.entityManager.nameOf(entity)} is not laid out`);
    const scale = tree.scaleOf(node);
    return {x: (rect.x + rect.width * HALF) * scale, y: (rect.y + rect.height * HALF) * scale};
}

export function movePointer(world: DebugWorld, point: ScreenPoint): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerMove", x: point.x, y: point.y, ...NO_MODIFIERS});
}

export function pressPointer(world: DebugWorld, point: ScreenPoint, pointerKind: PointerKind = PointerKind.Mouse): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerDown", button: PointerButton.Left, x: point.x, y: point.y, pointerKind, ...NO_MODIFIERS});
}

export function releasePointer(world: DebugWorld, point: ScreenPoint, pointerKind: PointerKind = PointerKind.Mouse): void {
    world.resources.getOrCreate(Input).enqueue({type: "pointerUp", button: PointerButton.Left, x: point.x, y: point.y, pointerKind, ...NO_MODIFIERS});
}
