import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig} from "../../generated/resources";
import {simulationStepMs} from "../session";
import {EnemyLookSystem} from "./enemyLookSystem";
import {HitFlashes} from "./hitFlashes";

export class HitFlashSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [EnemyLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(HitFlashes);
    }

    onUpdate(): void {
        const flashes = this.world.resources.get(HitFlashes);
        if (flashes.entities.length === 0) return;
        const stepMs = simulationStepMs(this.world), entities = this.world.entityManager;
        for (let i = flashes.entities.length - 1; i >= 0; i--) {
            flashes.remainingMs[i] -= stepMs;
            if (flashes.remainingMs[i] > 0) continue;
            const entity = flashes.entities[i];
            flashes.removeAt(i);
            const sprite = entities.getComponent<Sprite>(entity, Sprite), enemy = entities.getComponent<Enemy>(entity, Enemy);
            if (sprite === undefined || enemy === undefined) continue;
            if (sprite.image !== undefined) sprite.image = flashes.restImageOf(sprite.image);
            sprite.tint = enemy.woundedTint;
        }
    }
}
