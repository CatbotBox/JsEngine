import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InterpolatedGhost, NetworkSettings, positionQuantizeStepOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {Digger} from "../diggers/diggerComponents";
import {DiggerWalkSystem} from "../diggers/diggerWalkSystem";
import {HeapPlaces} from "./heapPlaces";
import {ScrapHeap} from "./jobComponents";
import {JobToolSystem} from "./jobToolSystem";

const DIGGER_ROWS = {write: {position: LocalPosition}};
const NO_DISTANCE = 0;
const NO_STEP = 0;

function snappedTo(value: number, step: number): number {
    return step > NO_STEP ? Math.round(value / step) * step : value;
}

export class HeapEdgeSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, LocalPosition], [InterpolatedGhost]);
    private readonly _heaps = this.createEntityQuery([ScrapHeap, LocalToWorld]);

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [DiggerWalkSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [JobToolSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
        this.requireAnyForUpdate(this._heaps);
    }

    public onUpdate(): void {
        const {resources} = this.world, places = resources.getOrCreate(HeapPlaces), {bodyRadiusUnits} = resources.get(UnderworksConfig).walk;
        const step = positionQuantizeStepOf(resources.tryGet(NetworkSettings));
        places.gather(this._heaps);
        this._diggers.stream(DIGGER_ROWS).consume(({position}) => {
            for (const {x, y, coreUnits} of places.all) {
                const awayX = position.x - x, awayY = position.y - y, distance = Math.hypot(awayX, awayY), nearest = coreUnits + bodyRadiusUnits;
                if (distance >= nearest || distance === NO_DISTANCE) continue;
                const nextX = snappedTo(x + awayX / distance * nearest, step), nextY = snappedTo(y + awayY / distance * nearest, step);
                if (nextX === position.x && nextY === position.y) return Unchanged;
                position.x = nextX;
                position.y = nextY;
                return undefined;
            }
            return Unchanged;
        });
    }
}
