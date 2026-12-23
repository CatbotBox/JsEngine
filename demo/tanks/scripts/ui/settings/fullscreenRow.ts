import type {World} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {UiEvents, UiToggle} from "@jsengine/engine/ui";
import type {TanksMenu} from "../menu/menuPage";
import {TanksFullscreenRow, TanksFullscreenToggle} from "./settingsComponents";

export class FullscreenRow {
    public constructor(private readonly _world: World) {
    }

    public togglesByClick(): boolean {
        const changes = this._world.resources.tryGet(UiEvents)?.of("change"), entityManager = this._world.entityManager;
        return changes?.some(change => entityManager.hasComponent(change.target, TanksFullscreenToggle)) === true && this.toggles();
    }

    public toggles(): boolean {
        return this.switchesTo(!this.hostWindow.fullscreen);
    }

    public switchesTo(fullscreen: boolean): boolean {
        const hostWindow = this.hostWindow;
        if (!hostWindow.fullscreenSwitchable || hostWindow.fullscreen === fullscreen) return false;
        hostWindow.requestFullscreen(fullscreen);
        return true;
    }

    public refresh(menu: TanksMenu): void {
        const hostWindow = this.hostWindow, entityManager = this._world.entityManager;
        menu.show(TanksFullscreenRow, hostWindow.fullscreenSwitchable);
        for (const entity of menu.entities) {
            const toggle = entityManager.exists(entity) && entityManager.hasComponent(entity, TanksFullscreenToggle) ? entityManager.getComponent<UiToggle>(entity, UiToggle) : undefined;
            if (toggle !== undefined && toggle.on !== hostWindow.fullscreen) toggle.on = hostWindow.fullscreen;
        }
    }

    private get hostWindow(): HostWindow {
        return this._world.resources.getOrCreate(HostWindow);
    }
}
