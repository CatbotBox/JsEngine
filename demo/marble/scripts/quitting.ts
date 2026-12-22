import type {World} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";

export function runsInBrowser(world: World): boolean {
    return world.resources.tryGet(HostWindow)?.fullscreenNeedsPlayerAction === true;
}

export function quitUnlessInBrowser(world: World): void {
    if (!runsInBrowser(world)) world.requestQuit();
}
