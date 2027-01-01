import {isQuickPlayOffered} from "@jsengine/engine/coop";
import {CoopMenuPlace, isCoopMenuOpen} from "@jsengine/engine/coop/menu";
import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {coveredScreenEdgesOf} from "@jsengine/engine/rendering";
import {UiOffset, UiSize} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/resources";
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
const WHOLE_SCREEN = 1;
const LEFT_ANCHOR = 0;
const FADE_ROWS = {read: {offset: UiOffset}, write: {size: UiSize}};
const OFFERED_ROWS = {read: {offered: SwarmOfferedFit}};
const EVERY_NODE = {includeDisabled: true, includeEntity: true} as const;

export class SwarmTitleSurroundingsSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _fades = this.createEntityQuery([SwarmEdgeFade, UiOffset, UiSize]);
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
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud, menuOpen = this._settingsMenus.hasEntity() || isHighScoresOpen(this.world), coopOpen = isCoopMenuOpen(this.world);
        if (hud !== undefined) showNode(this.world, hud.titlePanel, !menuOpen && !coopOpen);
        if (coopOpen && isQuickPlayOffered(this.world)) this._offeredFits.stream(OFFERED_ROWS, EVERY_NODE).forEach(({entity}) => applyOfferedFit(this.world, entity));
        this.entityManager.setEnabledStateForQuery(this._coopPlaces, !menuOpen);
        const shown = hud !== undefined && this.entityManager.isEnabled(hud.hud) && this.besideTouchSticks();
        this.entityManager.setEnabledStateForQuery(this._fades, shown);
        if (shown) this.fitFades();
    }

    private fitFades(): void {
        const {columns} = screenSpaceOf(this.world), {left, right} = coveredScreenEdgesOf(this.world), uncoveredShare = (WHOLE_SCREEN - left - right) * FADE_SCREEN_SHARE;
        this._fades.stream(FADE_ROWS).consume(({offset, size}) => {
            const width = columns * ((offset.anchorX === LEFT_ANCHOR ? left : right) + uncoveredShare);
            if (size.width === width) return Unchanged;
            size.width = width;
            return undefined;
        });
    }

    private besideTouchSticks(): boolean {
        const {view, viewIsOnScreen} = this.world.resources.get(SwarmArena);
        return viewIsOnScreen && view.widthUnits > view.heightUnits && !drawsInCells(this.world) && lastInputDeviceOf(this.world) === InputDevice.Touch;
    }
}
