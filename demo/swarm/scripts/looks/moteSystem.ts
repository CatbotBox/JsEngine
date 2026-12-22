import {BeforeTranslationSystemGroup, commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {activeRenderBackend, RenderBounds} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {SwarmConfig} from "../../generated/config";
import {simulationStepMs} from "../session";
import {Mote, Motes} from "./motes";
import {TurningArtSystem} from "./turningArtSystem";

const MOTE_ENTITY_NAME = "mote";
const MOTE_ROWS = {read: {mote: Mote}, write: {sprite: Sprite, position: LocalPosition}};
const FULL_OPACITY = 1;

export class MoteSystem extends System {
    private _motes = this.createEntityQuery([Mote, Sprite, LocalPosition]);
    private _spawnQueued = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TurningArtSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const backend = activeRenderBackend(this.world);
        if (backend === undefined || backend === "cells") return;
        const config = this.world.resources.get(SwarmConfig).motes, motes = this.world.resources.getOrCreate(Motes);
        if (this._motes.entityCountIncludingDisabled() === 0) {
            if (!this._spawnQueued) this.spawn(config.capacity, config.depthUnits);
            this._spawnQueued = true;
            return;
        }
        this._spawnQueued = false;
        motes.resize(config.capacity);
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND, kept = Math.exp(-config.dragPerSecond * stepSeconds);
        this._motes.stream(MOTE_ROWS).consume(({mote, sprite, position}) => {
            const state = motes.states[mote.slot];
            if (state?.clip === undefined) return Unchanged;
            const life = state.ageMs / state.lifeMs, frames = state.clip.frames;
            if (life >= 1) {
                state.clip = undefined;
                sprite.image = undefined;
                return undefined;
            }
            sprite.image = frames[Math.floor(life * frames.length)];
            sprite.tint = state.tint;
            sprite.opacity = FULL_OPACITY - life * life;
            position.x = state.x;
            position.y = state.y;
            state.ageMs += stepMs;
            state.x += state.xUnitsPerSecond * stepSeconds;
            state.y += state.yUnitsPerSecond * stepSeconds;
            state.xUnitsPerSecond *= kept;
            state.yUnitsPerSecond *= kept;
            return undefined;
        });
    }

    private spawn(capacity: number, depthUnits: number): void {
        const buffer = commandBufferOf(this.world);
        for (let slot = 0; slot < capacity; slot++) {
            const mote = new Mote();
            mote.slot = slot;
            buffer.createEntity(MOTE_ENTITY_NAME, [new LocalPosition(0, 0, depthUnits), new Sprite(), new LocalToWorld(), new RenderBounds(), mote]);
        }
    }
}
