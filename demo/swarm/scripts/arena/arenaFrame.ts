import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {coveredScreenEdgesOf, NO_COVERED_SCREEN_EDGES, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {HALF} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UI_SIZE_MODES, UiOffset, UiSize} from "@jsengine/engine/ui";
import {SwarmArenaFrame} from "./arenaComponents";
import {ShipContactSystem} from "../combat/shipContactSystem";
import {SwarmHud} from "../ui/hud/hudComponents";
import {isScreenUpright} from "../ui/look/uprightFit";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {FULL_ARENA_SCALE, fullExtentOf, SwarmArena, swarmUiScaleOf} from "./arena";

const BORDER_UNITS = 1;
const NO_INSET = 0;
const HUD_INSIDE_FRAME_MIN_ROWS = 30;
const SCREEN_EDGE = 0;
const NO_SIZE = 0;
const UNPLACED = -1;
const HUD_ROW = {hud: SwarmHud};

export class SwarmArenaFrameSystem extends System {
    private _frames = this.createEntityQuery([SwarmArenaFrame]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _placedBorder: Entity = NULL_ENTITY;
    private _placedHud: Entity = NULL_ENTITY;
    private _placedScreenWidth = UNPLACED;
    private _placedScreenHeight = UNPLACED;
    private _placedArenaWidth = UNPLACED;
    private _placedArenaHeight = UNPLACED;
    private _placedUiScale = UNPLACED;
    private _placedCovered = NO_COVERED_SCREEN_EDGES;
    private _placedBeyondArena = false;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmArena);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._frames);
    }

    onUpdate(): void {
        const frame = this._frames.tryGetSingleton({frame: SwarmArenaFrame})?.frame;
        if (frame === undefined) return;
        const arena = this.world.resources.get(SwarmArena);
        if (!arena.viewIsOnScreen) return;
        const hud = this._huds.tryGetSingleton(HUD_ROW)?.hud.hud ?? NULL_ENTITY, uiScale = swarmUiScaleOf(this.world);
        const screenWidth = arena.view.widthUnits, screenHeight = arena.view.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const arenaWidth = fullExtentOf(arena.halfWidthUnits), arenaHeight = fullExtentOf(arena.halfHeightUnits) / SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const covered = coveredScreenEdgesOf(this.world), beyondArena = this.isHudBeyondArena();
        if (frame.border === this._placedBorder && hud === this._placedHud && uiScale === this._placedUiScale && covered === this._placedCovered && beyondArena === this._placedBeyondArena
            && screenWidth === this._placedScreenWidth && screenHeight === this._placedScreenHeight
            && arenaWidth === this._placedArenaWidth && arenaHeight === this._placedArenaHeight) return;
        this._placedBorder = frame.border;
        this._placedHud = hud;
        this._placedUiScale = uiScale;
        this._placedCovered = covered;
        this._placedBeyondArena = beyondArena;
        this._placedScreenWidth = screenWidth;
        this._placedScreenHeight = screenHeight;
        this._placedArenaWidth = arenaWidth;
        this._placedArenaHeight = arenaHeight;
        const left = (screenWidth - arenaWidth) * HALF, top = (screenHeight - arenaHeight) * HALF;
        const right = left + arenaWidth, bottom = top + arenaHeight;
        this.placeNode(frame.top, SCREEN_EDGE, SCREEN_EDGE, screenWidth, top);
        this.placeNode(frame.bottom, SCREEN_EDGE, bottom, screenWidth, screenHeight - bottom);
        this.placeNode(frame.left, SCREEN_EDGE, top, left, arenaHeight);
        this.placeNode(frame.right, right, top, screenWidth - right, arenaHeight);
        const borderLeft = Math.max(SCREEN_EDGE, left - BORDER_UNITS), borderTop = Math.max(SCREEN_EDGE, top - BORDER_UNITS);
        const borderRight = Math.min(screenWidth, right + BORDER_UNITS), borderBottom = Math.min(screenHeight, bottom + BORDER_UNITS);
        this.placeNode(frame.border, borderLeft, borderTop, borderRight - borderLeft, borderBottom - borderTop);
        const smallScreen = arena.uiScaleMultiplier > FULL_ARENA_SCALE;
        const hudInsetRows = smallScreen || screenHeight / uiScale >= HUD_INSIDE_FRAME_MIN_ROWS ? BORDER_UNITS : NO_INSET;
        const hudInsetColumns = BORDER_UNITS * arena.uiScaleMultiplier;
        const limits = beyondArena ? {left: SCREEN_EDGE, top: SCREEN_EDGE, right: screenWidth, bottom: screenHeight}
            : {left: borderLeft + hudInsetColumns, top: borderTop + hudInsetRows, right: borderRight - hudInsetColumns, bottom: borderBottom - hudInsetRows};
        const hudLeft = Math.max(limits.left, covered.left * screenWidth), hudTop = Math.max(limits.top, covered.top * screenHeight);
        const hudWidth = Math.min(limits.right, screenWidth - covered.right * screenWidth) - hudLeft;
        const hudHeight = Math.min(limits.bottom, screenHeight - covered.bottom * screenHeight) - hudTop;
        this.placeNode(hud, hudLeft / uiScale, hudTop / uiScale, hudWidth / uiScale, hudHeight / uiScale);
    }

    private isHudBeyondArena(): boolean {
        return this.world.resources.tryGet(SwarmState)?.phase === SwarmPhase.GameOver && isScreenUpright(this.world);
    }

    private placeNode(entity: Entity, x: number, y: number, width: number, height: number): void {
        const entities = this.world.entityManager;
        const offset = entities.getComponent<UiOffset>(entity, UiOffset), size = entities.getComponent<UiSize>(entity, UiSize);
        if (offset === undefined || size === undefined) return;
        offset.x = x;
        offset.y = y;
        size.widthMode = UI_SIZE_MODES.fixed;
        size.heightMode = UI_SIZE_MODES.fixed;
        size.width = Math.max(NO_SIZE, width);
        size.height = Math.max(NO_SIZE, height);
    }
}
