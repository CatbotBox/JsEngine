import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UI_SIZE_MODES, UiLayout, UiScale, UiSize} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/config";
import {SwarmHudSystem} from "../hud/hud";
import {SwarmLooseGap, SwarmUiFit} from "./lookComponents";
import {drawsInCells, fittedScale, uiRootOf, uiSpaceOf} from "./uiSpace";

const UNSCALED = 1;
const NO_GAP_ROWS = 0;
const CONTENT_WIDTH = 0;
const FIT_ROWS = {read: {fit: SwarmUiFit}, write: {scale: UiScale}};
const GAP_ROWS = {read: {gap: SwarmLooseGap}, write: {layout: UiLayout}};
const EVERY_NODE = {includeDisabled: true, includeEntity: true} as const;

export class SwarmUiFitSystem extends System {
    private _fitted = this.createEntityQuery([SwarmUiFit, UiScale]);
    private _loose = this.createEntityQuery([SwarmLooseGap, UiLayout]);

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
    }

    onUpdate(): void {
        const inCells = drawsInCells(this.world);
        this._fitted.stream(FIT_ROWS, EVERY_NODE).forEach(({entity, fit, scale}) => {
            const fitted = inCells ? UNSCALED : fittedScale(fit, uiSpaceOf(this.world, uiRootOf(this.world, entity)));
            this.widen(entity, fit.fixedColumns * fitted);
            if (fitted === scale.scale) return Unchanged;
            scale.scale = fitted;
            return undefined;
        });
        this._loose.stream(GAP_ROWS, EVERY_NODE).forEach(({gap, layout}) => {
            const rows = inCells ? NO_GAP_ROWS : gap.rows;
            if (rows === layout.gap) return Unchanged;
            layout.gap = rows;
            return undefined;
        });
    }

    private widen(entity: Entity, parentColumns: number): void {
        const size = parentColumns === CONTENT_WIDTH ? undefined : this.world.entityManager.getComponent<UiSize>(entity, UiSize);
        if (size === undefined || (size.widthMode === UI_SIZE_MODES.fixed && size.width === parentColumns)) return;
        size.widthMode = UI_SIZE_MODES.fixed;
        size.width = parentColumns;
    }
}
