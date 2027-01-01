import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import {LocalPosition, LocalScale, Parent} from "@jsengine/engine/translation";
import {ConveyorSystem} from "./conveyors";
import {fullEffectsShown} from "./effectsLevel";
import {ConveyorArrow} from "./pieceComponents";
import {MarbleConfig, MarbleState} from "../generated/resources";

const STILL_UNITS = 0;
const WHOLE = 1;
const CENTRED = 0.5;
const BOTH_HALVES = 2;
const ARROWS_PER_BELT = 4;
const ARROW_ROWS = {read: {parent: Parent, arrow: ConveyorArrow}, write: {position: LocalPosition, scale: LocalScale}};

interface ArrowRow {
    readonly parent: Readonly<Pick<Parent, "entity">>;
    readonly arrow: Readonly<Pick<ConveyorArrow, "slot" | "halfLengthUnits">>;
    readonly position: LocalPosition;
    readonly scale: LocalScale;
}

export class ConveyorLookSystem extends System {
    private readonly arrows = this.createEntityQuery([ConveyorArrow, Parent, LocalPosition, LocalScale]);
    private _travelledUnits = STILL_UNITS;

    public get travelledUnits(): number {
        return this._travelledUnits;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ConveyorSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.arrows);
    }

    onUpdate(): void {
        if (this.world.resources.get(MarbleState).paused) return;
        const tuning = this.world.resources.get(MarbleConfig).conveyors;
        if (fullEffectsShown(this.world)) this._travelledUnits += tuning.arrowUnitsPerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND;
        else this._travelledUnits = STILL_UNITS;
        this.arrows.stream(ARROW_ROWS).consume(this.advance);
    }

    private readonly advance = ({parent, arrow, position, scale}: ArrowRow): typeof Unchanged | undefined => {
        const beltHalf = this.world.entityManager.getComponent<LocalScale>(parent.entity, LocalScale)?.z;
        if (beltHalf === undefined) return Unchanged;
        const along = ((arrow.slot + CENTRED) / ARROWS_PER_BELT + this._travelledUnits / (BOTH_HALVES * beltHalf)) % WHOLE;
        const z = BOTH_HALVES * along - WHOLE, toEndUnits = (WHOLE - Math.abs(z)) * beltHalf;
        const half = Math.min(arrow.halfLengthUnits, toEndUnits) / beltHalf;
        if (position.z === z && scale.z === half) return Unchanged;
        position.z = z;
        scale.z = half;
        return undefined;
    };
}
