import {commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {Entity, World} from "../../../src/engine/core";
import {Sprite} from "../../../src/engine/rendering/2d";
import {PrefabSpawner} from "../../../src/engine/scene";
import {LocalPosition} from "../../../src/engine/translation";
import {woundEnemy} from "../../../demo/swarm/scripts/combat/enemyDamage";
import {Dasher, DasherPhase} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {HitFlashes} from "../../../demo/swarm/scripts/fx/hitFlashes";
import {SwarmConfig} from "../../../demo/swarm/generated/resources";
import {enemyPrefabEndingWith} from "./entities";
import {expect} from "../integrationReport";

export const DASHER_PREFAB_SUFFIX = "dasher.prefab.json";

const FIRST_HIT_TICKS_BEFORE_WIND_UP = 5;
const LAST_HIT_TICKS_AFTER_WIND_UP = 3;
const TICKS_UNTIL_WIND_UP = FIRST_HIT_TICKS_BEFORE_WIND_UP + 1;
const MAX_TICKS = 240;
const ONE_DAMAGE = 1;
const HEX_RADIX = 16;

interface DasherStage {
    readonly player: string;
    readonly simulated: World;
    readonly shown: World;
    readonly tickMs: number;
    readonly x: number;
    readonly y: number;
    tick(): void | Promise<void>;
}

interface DasherView {
    readonly entity: Entity;
    readonly dasher: Dasher;
    readonly enemy: Enemy;
    readonly sprite: Sprite;
}

function dasherIn(world: World): DasherView | undefined {
    let found: DasherView | undefined;
    const query = new EntityQuery(world, [Dasher, Enemy, Sprite]);
    query.stream({write: {dasher: Dasher, enemy: Enemy, sprite: Sprite}}, {includeEntity: true}).forEach(({entity, dasher, enemy, sprite}) => {
        if (enemy.hitPoints > 0) found = {entity, dasher, enemy, sprite};
    });
    query.dispose();
    return found;
}

function flashing(world: World, {sprite}: DasherView): boolean {
    return world.resources.tryGet(HitFlashes)?.isFlashImage(sprite.image) === true;
}

function hitDasher(world: World): void {
    const {entity, enemy} = dasherIn(world)!;
    enemy.hitPoints -= ONE_DAMAGE;
    woundEnemy(world, entity, enemy);
}

async function spawnDasher({simulated, shown, x, y, tick}: DasherStage): Promise<void> {
    const prefab = enemyPrefabEndingWith(simulated.resources.get(SwarmConfig), DASHER_PREFAB_SUFFIX);
    const position = simulated.resources.get(PrefabSpawner).spawn(commandBufferOf(simulated), prefab).rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    for (let ticks = 0; ticks < MAX_TICKS && dasherIn(shown) === undefined; ticks++) await tick();
}

export async function checkDasherHitTints(stage: DasherStage): Promise<void> {
    const {player, simulated, shown, tickMs, tick} = stage, wrong: string[] = [];
    let windUpsBegunInFlash = 0, windUpsHit = 0;
    for (let hitTick = TICKS_UNTIL_WIND_UP - FIRST_HIT_TICKS_BEFORE_WIND_UP; hitTick <= TICKS_UNTIL_WIND_UP + LAST_HIT_TICKS_AFTER_WIND_UP; hitTick++) {
        await spawnDasher(stage);
        dasherIn(simulated)!.dasher.phaseRemainingMs = TICKS_UNTIL_WIND_UP * tickMs;
        let phaseBefore: DasherPhase = DasherPhase.Drifting, flashedBefore = false, over = false;
        for (let ticks = 0; ticks < MAX_TICKS && !over; ticks++) {
            if (ticks === hitTick) hitDasher(simulated);
            await tick();
            const view = dasherIn(shown)!, flash = flashing(shown, view), windingUp = view.dasher.phase === DasherPhase.WindingUp;
            if (windingUp && phaseBefore !== DasherPhase.WindingUp && flashedBefore) windUpsBegunInFlash++;
            if (windingUp && flash && !flashedBefore) windUpsHit++;
            over = view.dasher.phase === DasherPhase.Lunging && !flash;
            phaseBefore = view.dasher.phase;
            flashedBefore = flash;
        }
        const {enemy, sprite} = dasherIn(shown)!;
        if (!over || sprite.tint !== enemy.woundedTint) wrong.push(`#${sprite.tint.toString(HEX_RADIX)} after a hit ${TICKS_UNTIL_WIND_UP - hitTick} ticks before it`);
        commandBufferOf(simulated).destroyEntity(dasherIn(simulated)!.entity);
        for (let ticks = 0; ticks < MAX_TICKS && dasherIn(shown) !== undefined; ticks++) await tick();
    }
    expect(windUpsBegunInFlash > 0 && windUpsHit > 0 && wrong.length === 0,
        `${player} sees a dasher keep its wounded tint after a hit around its wind-up (${windUpsBegunInFlash} wind-ups began in a flash, ${windUpsHit} were hit, wrong: ${wrong.join(", ") || "none"})`);
}
