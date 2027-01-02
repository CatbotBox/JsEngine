import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, InterpolatedGhost, NetworkSettings, positionQuantizeStepOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {JobsConfig, UnderworksConfig} from "../../generated/resources";
import {Digger} from "../diggers/diggerComponents";
import {DiggerWalkSystem} from "../diggers/diggerWalkSystem";
import {isEmptied} from "./emptiedHeaps";
import {GATHERS_SCRAP} from "./gatherSystem";
import {HeapPlaces} from "./heapPlaces";
import {EmptiedHeaps, ScrapHeap, Worker} from "./jobComponents";
import {jobOf} from "./jobList";
import {JobToolSystem} from "./jobToolSystem";

const DIGGER_ROWS = {read: {input: ActionInput, worker: Worker, emptied: EmptiedHeaps}, write: {position: LocalPosition}};
const NO_DISTANCE = 0;
const NO_STEP = 0;
const NO_GLIDE = 0;
const GLIDES_ON = 1;
const GLIDES_BACK = -1;

function snappedTo(value: number, step: number): number {
    return step > NO_STEP ? Math.round(value / step) * step : value;
}

function glideAround(awayX: number, awayY: number, pushX: number, pushY: number): number {
    return awayX * pushY - awayY * pushX >= 0 ? GLIDES_ON : GLIDES_BACK;
}

export class HeapEdgeSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, ActionInput, Worker, EmptiedHeaps, LocalPosition], [InterpolatedGhost]);
    private readonly _heaps = this.createEntityQuery([ScrapHeap, LocalToWorld]);
    private _actions!: ProjectInputActions;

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
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._heaps);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources} = this.world, places = resources.getOrCreate(HeapPlaces), {bodyRadiusUnits} = resources.get(UnderworksConfig).walk, jobs = resources.get(JobsConfig), {tick} = resources.get(PredictionTick);
        const step = positionQuantizeStepOf(resources.tryGet(NetworkSettings)), {walkLeft, walkRight, walkUp, walkDown} = this._actions;
        places.gather(this._heaps);
        this._diggers.stream(DIGGER_ROWS).consume(({position, input, worker, emptied}) => {
            for (const {x, y, number, coreUnits} of places.all) {
                const awayX = position.x - x, awayY = position.y - y, distance = Math.hypot(awayX, awayY), nearest = coreUnits + bodyRadiusUnits;
                if (distance >= nearest || distance === NO_DISTANCE) continue;
                const worksHere = jobOf(jobs, worker.job)?.activity === GATHERS_SCRAP && !isEmptied(emptied, number, tick);
                const turns = worksHere ? NO_GLIDE : glideAround(awayX, awayY, actionInputAxis(input, walkRight, walkLeft), actionInputAxis(input, walkDown, walkUp)) * (nearest - distance) / nearest;
                const angle = Math.atan2(awayY, awayX) + turns, nextX = snappedTo(x + Math.cos(angle) * nearest, step), nextY = snappedTo(y + Math.sin(angle) * nearest, step);
                if (nextX === position.x && nextY === position.y) return Unchanged;
                position.x = nextX;
                position.y = nextY;
                return undefined;
            }
            return Unchanged;
        });
    }
}
