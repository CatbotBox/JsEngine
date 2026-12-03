import {rolesOverlap} from "../core/networkRoles";
import type {NetworkRoles} from "../core/networkRoles";
import type {System, SystemCtor} from "../core/system";
import {SystemGroup} from "../core/systemGroup";
import type {World} from "../core/world";

function collectSystemsOutsideRoles(group: SystemGroup, roles: NetworkRoles, outside: System[]): void {
    for (const system of group.systems) {
        if (!rolesOverlap(system.networkRoles(), roles)) outside.push(system);
        else if (system instanceof SystemGroup) collectSystemsOutsideRoles(system, roles, outside);
    }
}

function collectClassesWithin(system: System, classes: SystemCtor<System>[]): void {
    classes.push(system.constructor as SystemCtor<System>);
    if (system instanceof SystemGroup) for (const member of system.systems) collectClassesWithin(member, classes);
}

function systemsOutsideRoles(world: World, roles: NetworkRoles): System[] {
    const outside: System[] = [];
    const root = world.rootSystemGroup;
    if (root !== undefined) collectSystemsOutsideRoles(root, roles, outside);
    return outside;
}

export function systemClassesOutsideNetworkRoles(world: World, roles: NetworkRoles): SystemCtor<System>[] {
    const classes: SystemCtor<System>[] = [];
    for (const system of systemsOutsideRoles(world, roles)) collectClassesWithin(system, classes);
    return classes;
}

export function restrictToNetworkRoles(world: World, roles: NetworkRoles): readonly System[] {
    const removed = systemsOutsideRoles(world, roles);
    for (const system of removed) system.destroy();
    return removed;
}
