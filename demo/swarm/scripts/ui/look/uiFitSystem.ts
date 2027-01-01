import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UI_SIZE_MODES, UiScale, UiSize} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/resources";
import {SwarmHudSystem} from "../hud/hud";
import {SwarmUiFit} from "./lookComponents";
import {drawsInCells, enclosingScaleOf, fittedScale, scaleWithin, uiRootOf, uiSpaceOf} from "./uiSpace";
import type {FitLimits} from "./uiSpace";
import {fitLimitsOf} from "./uprightFit";

const UNSCALED = 1;
const CONTENT_WIDTH = 0;
const FIT_ROWS = {read: {fit: SwarmUiFit}, write: {scale: UiScale}};
const EVERY_NODE = {includeDisabled: true, includeEntity: true} as const;

export class SwarmUiFitSystem extends System {
    private _fitted = this.createEntityQuery([SwarmUiFit, UiScale]);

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
            const fitted = inCells ? UNSCALED : this.scaleFor(entity, fit);
            this.widen(entity, fit.fixedColumns * fitted);
            if (fitted === scale.scale) return Unchanged;
            scale.scale = fitted;
            return undefined;
        });
    }

    private scaleFor(entity: Entity, fit: FitLimits): number {
        const {columns, rows} = uiSpaceOf(this.world, uiRootOf(this.world, entity)), enclosing = enclosingScaleOf(this.world, entity);
        return scaleWithin(this.world, fittedScale(fitLimitsOf(this.world, entity, fit), {columns: columns / enclosing, rows: rows / enclosing}), enclosing);
    }

    private widen(entity: Entity, parentColumns: number): void {
        const size = parentColumns === CONTENT_WIDTH ? undefined : this.world.entityManager.getComponent<UiSize>(entity, UiSize);
        if (size === undefined || (size.widthMode === UI_SIZE_MODES.fixed && size.width === parentColumns)) return;
        size.widthMode = UI_SIZE_MODES.fixed;
        size.width = parentColumns;
    }
}
