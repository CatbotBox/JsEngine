import {SystemGroup} from "../../engine/core";
import type {World} from "../../engine/core";

function applyDerivationsIn(group: SystemGroup): void {
    for (const system of group.systems) {
        if (system instanceof SystemGroup) {
            if (system.enabled) applyDerivationsIn(system);
        } else if (system.derivesOnlyPresentation()) {
            system.update();
        }
    }
}

export function applyPresentationDerivations(world: World): void {
    const root = world.rootSystemGroup;
    if (root !== undefined) applyDerivationsIn(root);
}
