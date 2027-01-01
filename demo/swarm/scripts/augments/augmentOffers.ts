import type {World} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {seededRandomOf} from "@jsengine/engine/math";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";

const NO_CHOICES = 0;
const NO_EXCLUDED_CHOICES: readonly Int[] = [];

function drawChoices(world: World, pool: Int[], count: number, drawn: Int[]): void {
    const random = seededRandomOf(world, world.resources.get(SwarmConfig).randomSeed);
    for (let i = 0; i < count; i++) {
        const swap = i + random.indexBelow(pool.length - i);
        const picked = pool[swap];
        pool[swap] = pool[i];
        pool[i] = picked;
        drawn.push(picked);
    }
}

export function offerAugments(world: World, state: SwarmState, excluded: readonly Int[] = NO_EXCLUDED_CHOICES): void {
    const augments = world.resources.get(SwarmConfig).augments;
    const count = Math.min(augments.choices, augments.list.length);
    if (count <= NO_CHOICES) throw new Error(`SwarmConfig.augments offers no choices: set "choices" and list augments in ${SWARM_CONFIG_FILE}`);
    const fresh: Int[] = [], repeated: Int[] = [], drawn: Int[] = [];
    for (let index = 0; index < augments.list.length; index++) (excluded.includes(index) ? repeated : fresh).push(index);
    const freshCount = Math.min(count, fresh.length);
    drawChoices(world, fresh, freshCount, drawn);
    drawChoices(world, repeated, count - freshCount, drawn);
    state.augmentChoices = drawn;
    state.phase = SwarmPhase.Choosing;
}
