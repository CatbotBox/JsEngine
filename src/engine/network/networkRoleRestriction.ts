import {rolesOverlap} from "../core/networkRoles";
import type {NetworkRoles} from "../core/networkRoles";
import type {System} from "../core/system";
import {SystemGroup} from "../core/systemGroup";
import type {World} from "../core/world";

function collectSystemsOutsideRoles(group: SystemGroup, roles: NetworkRoles, outside: System[]): void {
    for (const system of group.systems) {
        if (!rolesOverlap(system.networkRoles(), roles)) outside.push(system);
        else if (system instanceof SystemGroup) collectSystemsOutsideRoles(system, roles, outside);
    }
}

export function restrictToNetworkRoles(world: World, roles: NetworkRoles): readonly System[] {
    const removed: System[] = [];
    const root = world.rootSystemGroup;
    if (root !== undefined) collectSystemsOutsideRoles(root, roles, removed);
    for (const system of removed) system.destroy();
    return removed;
}
