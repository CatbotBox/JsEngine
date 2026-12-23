import type {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {HostWindow} from "./hostWindow";

export function quittingOffered(world: World): boolean {
    const hostWindow = world.resources.tryGet(HostWindow);
    if (hostWindow?.reported === true) return !hostWindow.fullscreenNeedsPlayerAction;
    return world.resources.tryGet(HostCommands)?.player === undefined;
}

export function quitWhereOffered(world: World): void {
    if (quittingOffered(world)) world.requestQuit();
}
