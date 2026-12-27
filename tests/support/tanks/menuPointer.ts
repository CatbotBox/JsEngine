import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {CoopMenuButton} from "../../../src/engine/coop/menu";
import type {CoopMenuAction} from "../../../src/engine/coop/menu";
import {TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import type {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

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

export function coopButtonOf(world: DebugWorld, action: CoopMenuAction): Entity {
    let found: Entity | undefined;
    const query = new EntityQuery(world, [CoopMenuButton]);
    query.stream({read: {button: CoopMenuButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found ??= entity;
    });
    query.dispose();
    if (found === undefined) throw new Error(`no co-op button shows for "${action}"`);
    return found;
}
