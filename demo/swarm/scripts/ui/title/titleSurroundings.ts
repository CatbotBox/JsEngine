import {isQuickPlayOffered} from "@jsengine/engine/coop";
import {CoopMenuPlace, isCoopMenuOpen} from "@jsengine/engine/coop/menu";
import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UiSize} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/config";
import {SwarmArena} from "../../arena/arena";
import {SwarmHudSystem} from "../hud/hud";
import {SwarmHud} from "../hud/hudComponents";
import {showNode} from "../hud/hudLabels";
import {SwarmOfferedFit} from "../look/lookComponents";
import {applyOfferedFit} from "../look/offeredFit";
import {drawsInCells, screenSpaceOf} from "../look/uiSpace";
import {isHighScoresOpen} from "../highScores/highScoresState";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmEdgeFade} from "./titleComponents";

const FADE_SCREEN_SHARE = 0.16;
const FADE_ROWS = {read: {fade: SwarmEdgeFade}, write: {size: UiSize}};
const OFFERED_ROWS = {read: {offered: SwarmOfferedFit}};
const EVERY_NODE = {includeDisabled: true, includeEntity: true} as const;

export class SwarmTitleSurroundingsSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _fades = this.createEntityQuery([SwarmEdgeFade, UiSize]);
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _coopPlaces = this.createEntityQuery([CoopMenuPlace]);
    private _offeredFits = this.createEntityQuery([SwarmOfferedFit]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
    }

    onUpdate(): void {
        const titlePanel = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.titlePanel, menuOpen = this._settingsMenus.hasEntity() || isHighScoresOpen(this.world), coopOpen = isCoopMenuOpen(this.world);
        if (titlePanel !== undefined) showNode(this.world, titlePanel, !menuOpen && !coopOpen);
        if (coopOpen && isQuickPlayOffered(this.world)) this._offeredFits.stream(OFFERED_ROWS, EVERY_NODE).forEach(({entity}) => applyOfferedFit(this.world, entity));
        this.entityManager.setEnabledStateForQuery(this._coopPlaces, !menuOpen);
        const shown = this.besideTouchSticks(), width = screenSpaceOf(this.world).columns * FADE_SCREEN_SHARE;
        this._fades.stream(FADE_ROWS, EVERY_NODE).forEach(({entity, size}) => {
            showNode(this.world, entity, shown);
            if (!shown || size.width === width) return Unchanged;
            size.width = width;
            return undefined;
        });
    }

    private besideTouchSticks(): boolean {
        const {view, viewIsOnScreen} = this.world.resources.get(SwarmArena);
        return viewIsOnScreen && view.widthUnits > view.heightUnits && !drawsInCells(this.world) && lastInputDeviceOf(this.world) === InputDevice.Touch;
    }
}
