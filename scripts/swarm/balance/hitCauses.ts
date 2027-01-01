import {EntityQuery} from "../../../src/engine/core";
import type {ComponentCtor, Component, Entity, World} from "../../../src/engine/core";
import {PhysicsWorld, SphereCollider} from "../../../src/engine/physics";
import {PrefabSpawner} from "../../../src/engine/scene";
import {Boss} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Dasher, DasherPhase, Spitter, Splitter, Weaver} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/resources";
import type {BossKind} from "../../../demo/swarm/generated/resources";
import {ShipContactSystem} from "../../../demo/swarm/scripts/combat/shipContactSystem";
import {bossStatsOf} from "../../../demo/swarm/scripts/bosses/bossWaves";

const MARKERS: readonly ComponentCtor<Component>[] = [Dasher, Weaver, Spitter, Splitter];
const NO_MARKER = -1;
const SHIP_PLANE_Z = 0;
const UNKNOWN_CAUSE = "UNKNOWN";
const LUNGE_SUFFIX = " LUNGE";
const SHOT_SUFFIX = " SHOT";
const SPITTER_SHOT = "SPITTER SHOT";
const NO_RADIUS = 0;
const RADIUS_TOLERANCE_UNITS = 0.01;
const SHIP_ROWS = {ship: Ship, collider: SphereCollider};

interface EnemyTemplate {
    readonly name: string;
    readonly marker: number;
    readonly points: number;
    readonly armour: number;
    readonly radius: number;
}

export class HitCauses {
    private readonly templates: EnemyTemplate[] = [];
    private readonly ships: EntityQuery;

    public constructor(private readonly world: World, private readonly liveBoss: () => BossKind | undefined, onHit: (cause: string) => void) {
        const config = world.resources.get(SwarmConfig), spawner = world.resources.get(PrefabSpawner);
        for (const spawn of config.waves.enemies) {
            if (spawn.prefab === undefined) continue;
            const template = spawner.templateOf(spawn.prefab), enemy = template.rootComponentDefaults(Enemy);
            if (enemy === undefined) continue;
            const marker = MARKERS.findIndex(type => template.rootComponentDefaults(type) !== undefined);
            const radius = template.rootComponentDefaults(SphereCollider)?.radiusUnits ?? NO_RADIUS;
            this.templates.push({name: spawn.name, marker, points: enemy.points, armour: enemy.armour, radius});
        }
        this.ships = new EntityQuery(world, [Ship, SphereCollider]);
        const system = world.getOrCreateSystem(ShipContactSystem), update = system.onUpdate.bind(system);
        const state = world.resources.get(SwarmState);
        system.onUpdate = () => {
            const lives = state.lives, culprit = this.likelyCulprit(state);
            update();
            if (state.lives < lives) onHit(culprit);
        };
    }

    private likelyCulprit(state: SwarmState): string {
        const found = this.ships.tryGetSingleton(SHIP_ROWS) as {ship: Ship, collider: SphereCollider} | undefined;
        if (state.phase !== SwarmPhase.Playing || found === undefined || found.ship.invulnerableRemainingMs > 0) return UNKNOWN_CAUSE;
        const entities = this.world.entityManager, physics = this.world.resources.get(PhysicsWorld), ship = found.ship;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, found.collider.radiusUnits), hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = entities.getComponent<Enemy>(entity, Enemy);
            if (enemy !== undefined && enemy.hitPoints > 0) return this.enemyName(entity, enemy);
            if (entities.getComponent<EnemyShot>(entity, EnemyShot)?.spent === false) return this.shotName();
        }
        return UNKNOWN_CAUSE;
    }

    private enemyName(entity: Entity, enemy: Enemy): string {
        const entities = this.world.entityManager, config = this.world.resources.get(SwarmConfig);
        const boss = entities.getComponent<Boss>(entity, Boss);
        if (boss !== undefined) return bossStatsOf(config.bosses, boss.kind).name;
        const marker = MARKERS.findIndex(type => entities.getComponent(entity, type) !== undefined);
        const radius = entities.getComponent<SphereCollider>(entity, SphereCollider)?.radiusUnits ?? NO_RADIUS;
        const template = marker === NO_MARKER
            ? this.templates.find(candidate => candidate.marker === NO_MARKER && candidate.points === enemy.points && candidate.armour === enemy.armour && Math.abs(candidate.radius - radius) < RADIUS_TOLERANCE_UNITS)
            : this.templates.find(candidate => candidate.marker === marker);
        const name = template?.name ?? UNKNOWN_CAUSE;
        return entities.getComponent<Dasher>(entity, Dasher)?.phase === DasherPhase.Lunging ? name + LUNGE_SUFFIX : name;
    }

    private shotName(): string {
        const boss = this.liveBoss();
        return boss === undefined ? SPITTER_SHOT : bossStatsOf(this.world.resources.get(SwarmConfig).bosses, boss).name + SHOT_SUFFIX;
    }
}
