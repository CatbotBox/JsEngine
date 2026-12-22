import type {Entity, World} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {HostWindow} from "@jsengine/engine/hostWindow";

function hasPageHost(world: World): boolean {
    return world.resources.tryGet(HostCommands)?.player !== undefined;
}

export function canQuitGame(world: World): boolean {
    const hostWindow = world.resources.tryGet(HostWindow);
    return hostWindow?.reported === true ? !hostWindow.fullscreenNeedsPlayerAction : !hasPageHost(world);
}

export function quitGameIfPossible(world: World): void {
    if (canQuitGame(world)) world.requestQuit();
}

export function showQuitButtonIfPossible(world: World, button: Entity): void {
    const entityManager = world.entityManager, shown = canQuitGame(world);
    if (entityManager.exists(button) && entityManager.isEnabled(button) !== shown) entityManager.setEnabledState(button, shown);
}
