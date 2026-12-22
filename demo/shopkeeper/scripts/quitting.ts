import type {World} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {HostWindow} from "@jsengine/engine/hostWindow";

function pageMayReportWindow(world: World): boolean {
    return world.resources.tryGet(HostCommands)?.player !== undefined;
}

export function quittingOffered(world: World): boolean {
    const hostWindow = world.resources.tryGet(HostWindow);
    if (hostWindow?.reported === true) return !hostWindow.fullscreenNeedsPlayerAction;
    return !pageMayReportWindow(world);
}

export function quitWhereOffered(world: World): void {
    if (quittingOffered(world)) world.requestQuit();
}
