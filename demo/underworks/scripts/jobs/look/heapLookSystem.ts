import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, PredictionTick} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {JobLook} from "../../../generated/resources";
import {isEmptied} from "../emptiedHeaps";
import {HeapPlaces} from "../heapPlaces";
import {EmptiedHeaps, NO_HEAP, Worker} from "../jobComponents";
import {HeapLook} from "./lookComponents";
import {ownWorkerIn} from "./ownWorker";
import {StrikeEffectsSystem} from "./strikeEffectsSystem";

const HEAP_ROWS = {write: {look: HeapLook, scale: LocalScale, sprite: Sprite, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;
const FULL_SIZE = 1;
const SHOWN = 1;
const NO_BEND = 0;
const NO_DEPTH = 0;
const HALF_TURN_RAD = Math.PI;

export class HeapLookSystem extends System {
    private readonly _heaps = this.createEntityQuery([HeapLook, LocalScale, Sprite, LocalPosition]);
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [StrikeEffectsSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._heaps);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, {settlesMs, squash, wobbles, emptyScale, emptyOpacity, changesMs, hidesDepth, behindFromUnits} = resources.get(JobLook).heap, tick = resources.getOrCreate(PredictionTick).tick;
        const own = ownWorkerIn(this.world, this._workers), at = this.entityManager.getComponent<LocalPosition>(own, LocalPosition), emptied = this.entityManager.getComponent<EmptiedHeaps>(own, EmptiedHeaps), places = resources.getOrCreate(HeapPlaces), step = loopTiming.tickDeltaMs / changesMs;
        this._heaps.stream(HEAP_ROWS, WITH_ENTITIES).consume(({entity, look, scale, sprite, position}) => {
            const place = places.at(entity), isEmpty = emptied !== undefined && isEmptied(emptied, place?.number ?? NO_HEAP, tick);
            position.z = at !== undefined && place !== undefined && at.y < place.y + behindFromUnits ? hidesDepth : NO_DEPTH;
            look.fullness = Math.min(SHOWN, Math.max(NO_BEND, look.fullness + (isEmpty ? -step : step)));
            const left = Math.max(NO_BEND, FULL_SIZE - look.sinceHitMs / settlesMs), bend = left === NO_BEND ? NO_BEND : squash * left * left * Math.cos(look.sinceHitMs / settlesMs * wobbles * HALF_TURN_RAD);
            const size = emptyScale + (FULL_SIZE - emptyScale) * look.fullness;
            scale.x = size * (FULL_SIZE + bend);
            scale.y = size * (FULL_SIZE - bend);
            sprite.opacity = emptyOpacity + (SHOWN - emptyOpacity) * look.fullness;
            look.sinceHitMs += loopTiming.tickDeltaMs;
        });
    }
}
