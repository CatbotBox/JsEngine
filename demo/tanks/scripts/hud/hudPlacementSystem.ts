import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import {Camera, coveredScreenEdgesOf, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {UI_SIZE_MODES, UiOffset, UiSize} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/resources";
import {TanksHud} from "./hudComponents";

const HALF = 0.5;
const UNSIZED = 0;
const UNCUT = 0;
const SCREEN_ROWS = {screenSize: ScreenSize};

function cutUnits(coveredShare: number, screenUnits: number, marginUnits: number): number {
    return Math.max(UNCUT, coveredShare * screenUnits - marginUnits);
}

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
        const arenaWidth = Math.min(screen.x, config.viewWidthUnits), arenaHeight = Math.min(screen.y, config.viewHeightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH);
        const marginX = (screen.x - arenaWidth) * HALF, marginY = (screen.y - arenaHeight) * HALF, covered = coveredScreenEdgesOf(this.world);
        const cutLeft = cutUnits(covered.left, screen.x, marginX), cutTop = cutUnits(covered.top, screen.y, marginY);
        const left = marginX + cutLeft, top = marginY + cutTop;
        const width = Math.max(UNSIZED, arenaWidth - cutLeft - cutUnits(covered.right, screen.x, marginX));
        const height = Math.max(UNSIZED, arenaHeight - cutTop - cutUnits(covered.bottom, screen.y, marginY));
        if (offset.x !== left) offset.x = left;
        if (offset.y !== top) offset.y = top;
        if (size.widthMode !== UI_SIZE_MODES.fixed) size.widthMode = UI_SIZE_MODES.fixed;
        if (size.heightMode !== UI_SIZE_MODES.fixed) size.heightMode = UI_SIZE_MODES.fixed;
        if (size.width !== width) size.width = width;
        if (size.height !== height) size.height = height;
    }
}
