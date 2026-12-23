import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {EFFECTS_BUS} from "./audioBuses";
import {Gem, Marble} from "./components";
import {MarbleFlowSystem} from "./marbleFlow";
import {burstSparkles} from "./effectsLevel";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";

const NO_GEMS = 0;
const ORIGIN_UNITS = 0;

export function gemTotalOf(config: MarbleConfig, levelIndex: number): number {
    return config.levels[levelIndex]?.gemCount ?? NO_GEMS;
}

export class GemPickupSystem extends System {
    private readonly touches = new ContactEvents(this, [Marble], {others: [Gem]});
    private readonly gems = this.createEntityQuery([Gem]);
    private readonly burstOrigin = {xUnits: ORIGIN_UNITS, yUnits: ORIGIN_UNITS, zUnits: ORIGIN_UNITS};

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.gems);
    }

    onUpdate(): void {
        const entered = this.touches.update().entered, state = this.world.resources.get(MarbleState);
        if (state.phase !== MarblePhase.Playing || state.paused) return;
        for (let k = 0; k < entered.count; k++) this.collect(entered.otherAt(k), state);
    }

    private collect(gemEntity: Entity, state: MarbleState): void {
        const entities = this.world.entityManager, gem = entities.getComponent<Gem>(gemEntity, Gem);
        if (gem === undefined || gem.collected) return;
        gem.collected = true;
        state.gems++;
        const config = this.world.resources.get(MarbleConfig), position = entities.getComponent<LocalPosition>(gemEntity, LocalPosition);
        this.burstOrigin.xUnits = position?.x ?? ORIGIN_UNITS;
        this.burstOrigin.yUnits = position?.y ?? ORIGIN_UNITS;
        this.burstOrigin.zUnits = position?.z ?? ORIGIN_UNITS;
        burstSparkles(this.world, config.gems.burst, this.burstOrigin);
        if (config.sounds.gem !== undefined) AudioOneShot.play(this.world, config.sounds.gem, {volume: config.gems.volume, bus: EFFECTS_BUS});
        commandBufferOf(this.world).destroyEntity(gemEntity);
    }
}
