import type {World} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {HostWindow} from "@jsengine/engine/hostWindow";

export function quittingOffered(world: World): boolean {
    if (world.resources.tryGet(HostCommands)?.player === undefined) return true;
    const hostWindow = world.resources.tryGet(HostWindow);
    return hostWindow !== undefined && hostWindow.reported && !hostWindow.fullscreenNeedsPlayerAction;
}

export function quitWhereOffered(world: World): void {
    if (quittingOffered(world)) world.requestQuit();
}
