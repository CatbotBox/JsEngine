import {createSystems} from "./createSystems";
import type {System, SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import type {World} from "./world";

type GroupCtor = SystemCtor<SystemGroup>;

function ctorOf(system: System): SystemCtor<System> {
    return system.constructor as SystemCtor<System>;
}

function liveSubtreesOf(world: World, systems: readonly SystemCtor<System>[]): Set<System> {
    const reached = new Set<System>();
    const reach = (system: System): void => {
        if (reached.has(system)) return;
        reached.add(system);
        if (system instanceof SystemGroup) for (const child of system.systems) reach(child);
    };
    for (const ctor of systems) {
        const live = world.tryGetSystem(ctor);
        if (live !== undefined) reach(live);
    }
    return reached;
}

function groupsHolding(world: World, systems: ReadonlySet<System>): SystemGroup[] {
    const groups: SystemGroup[] = [];
    const visit = (group: SystemGroup): void => {
        if (group.systems.some(member => systems.has(member))) groups.push(group);
        for (const member of group.systems) if (member instanceof SystemGroup) visit(member);
    };
    const root = world.rootSystemGroup;
    if (root !== undefined) visit(root);
    return groups;
}

function memberOrdersOf(groups: readonly SystemGroup[]): Map<GroupCtor, SystemCtor<System>[]> {
    return new Map(groups.map((group): [GroupCtor, SystemCtor<System>[]] => [ctorOf(group) as GroupCtor, group.systems.map(ctorOf)]));
}

function restoreMemberOrders(world: World, orders: ReadonlyMap<GroupCtor, readonly SystemCtor<System>[]>): void {
    for (const [groupCtor, order] of orders) world.tryGetSystem(groupCtor)?.restoreOrder(order);
}

function changeNothing(): void {
}

export function recreateSystems(world: World, systems: readonly SystemCtor<System>[], changeBeforeCreation: () => void = changeNothing): void {
    const reached = liveSubtreesOf(world, systems);
    const inCreationOrder = [...world.systems()].filter(system => reached.has(system));
    const orders = memberOrdersOf(groupsHolding(world, reached));
    for (const system of [...inCreationOrder].reverse()) world.removeSystem(ctorOf(system));
    try {
        changeBeforeCreation();
        createSystems(world, inCreationOrder.map(ctorOf));
    } finally {
        restoreMemberOrders(world, orders);
    }
}
