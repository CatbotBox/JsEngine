import type {NetworkRoles} from "./networkRoles";
import {CLIENT_AND_SERVER_ROLES} from "./system";
import type {System, SystemCtor} from "./system";
import type {World} from "./world";

const NO_SHARED_ROLES = 0;

export function createSystems(world: World, systems: readonly SystemCtor<System>[], roles: NetworkRoles = CLIENT_AND_SERVER_ROLES): void {
    if (roles === CLIENT_AND_SERVER_ROLES) {
        for (const system of systems) world.getOrCreateSystem(system);
        return;
    }
    for (const system of systems) {
        if (world.hasSystem(system)) continue;
        if ((new system().networkRoles() & roles) !== NO_SHARED_ROLES) world.getOrCreateSystem(system);
    }
}
