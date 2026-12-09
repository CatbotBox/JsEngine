import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import {Camera, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {UI_SIZE_MODES, UiOffset, UiSize} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/config";
import {TanksHud} from "./hudComponents";

const HALF = 0.5;
const UNSIZED = 0;
const SCREEN_ROWS = {screenSize: ScreenSize};

export class HudPlacementSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _cameras = this.createEntityQuery([Camera, ScreenSize]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud.hud;
        const screen = this._cameras.tryGetSingleton(SCREEN_ROWS)?.screenSize;
        if (hud === undefined || screen === undefined || screen.x <= UNSIZED || screen.y <= UNSIZED) return;
        const config = this.world.resources.get(TanksConfig), entities = this.world.entityManager;
        const offset = entities.getComponent<UiOffset>(hud, UiOffset), size = entities.getComponent<UiSize>(hud, UiSize);
        if (offset === undefined || size === undefined) return;
        const width = Math.min(screen.x, config.viewWidthUnits), height = Math.min(screen.y, config.viewHeightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH);
        const left = (screen.x - width) * HALF, top = (screen.y - height) * HALF;
        if (offset.x !== left) offset.x = left;
        if (offset.y !== top) offset.y = top;
        if (size.widthMode !== UI_SIZE_MODES.fixed) size.widthMode = UI_SIZE_MODES.fixed;
        if (size.heightMode !== UI_SIZE_MODES.fixed) size.heightMode = UI_SIZE_MODES.fixed;
        if (size.width !== width) size.width = width;
        if (size.height !== height) size.height = height;
    }
}
