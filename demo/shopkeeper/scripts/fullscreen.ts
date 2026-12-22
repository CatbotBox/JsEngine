import {HostWindow} from "@jsengine/engine/hostWindow";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {DISPLAY_DOCUMENT} from "./shopSave";
import {ShopSystem} from "./shopSystem";

export function fullscreenSwitchable(world: World): boolean {
    return world.resources.getOrCreate(HostWindow).fullscreenSwitchable;
}

export function isFullscreen(world: World): boolean {
    return world.resources.getOrCreate(HostWindow).fullscreen;
}

export function toggleFullscreen(world: World): void {
    world.resources.getOrCreate(HostWindow).requestFullscreen(!isFullscreen(world));
}

export class ShopFullscreenSystem extends ShopSystem {
    private _restored = false;

    onUpdate(): void {
        const hostWindow = this.world.resources.getOrCreate(HostWindow);
        if (!hostWindow.fullscreenSwitchable) return;
        const saveData = this.world.resources.getOrCreate(SaveData);
        if (hostWindow.fullscreenChanged) saveData.save(DISPLAY_DOCUMENT, {fullscreen: hostWindow.fullscreen});
        if (this._restored) return;
        this._restored = true;
        if (!hostWindow.fullscreenNeedsPlayerAction && saveData.load(DISPLAY_DOCUMENT).fullscreen && !hostWindow.fullscreen) hostWindow.requestFullscreen(true);
    }
}
