import {EntityQuery} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {SphereCollider} from "../../../src/engine/physics";
import {LocalPosition} from "../../../src/engine/translation";
import {Velocity} from "../../../src/engine/motion";
import {Boss, BossPhase, Juggernaut, JuggernautAction} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Dasher, DasherPhase} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmConfig, SwarmState} from "../../../demo/swarm/generated/resources";
import type {BossKind, JuggernautConfig} from "../../../demo/swarm/generated/resources";
import {SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {shipLoadoutOf} from "../../../demo/swarm/scripts/augments/shipLoadouts";
import {NEVER_MS, ThreatField, ThreatKind} from "./threatField";
import type {BotView} from "./threatField";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const STILL = 0;
const ENEMY_ROWS = {read: {enemy: Enemy, position: LocalPosition, collider: SphereCollider}, optional: {dasher: Dasher, juggernaut: Juggernaut, boss: Boss}};
const SHOT_ROWS = {read: {shot: EnemyShot, position: LocalPosition, collider: SphereCollider, velocity: Velocity}};
const SHIP_ROWS = {ship: Ship, collider: SphereCollider};

function juggernautChargeSpeed(config: JuggernautConfig, boss: Boss): number {
    return boss.phase === BossPhase.Second ? config.phaseTwoChargeSpeedUnitsPerSecond : config.chargeSpeedUnitsPerSecond;
}

export class SwarmPerception {
    public readonly threats = new ThreatField();
    public liveBosses = 0;
    public firstLiveBoss: BossKind | undefined = undefined;
    private readonly enemies: EntityQuery;
    private readonly shots: EntityQuery;
    private readonly ships: EntityQuery;

    public constructor(private readonly world: World) {
        this.enemies = new EntityQuery(world, [Enemy, LocalPosition, SphereCollider]);
        this.shots = new EntityQuery(world, [EnemyShot, LocalPosition, SphereCollider, Velocity]);
        this.ships = new EntityQuery(world, [Ship, SphereCollider]);
    }

    public ship(): Ship {
        return this.ships.getSingleton({ship: Ship}).ship as Ship;
    }

    public view(frameMs: number): BotView {
        const world = this.world, {ship, collider} = this.ships.getSingleton(SHIP_ROWS) as {ship: Ship, collider: SphereCollider};
        const loadout = shipLoadoutOf(world, ship.model), arena = world.resources.get(SwarmArena);
        this.perceiveThreats();
        return {
            frameMs, shipX: ship.xUnits, shipY: ship.yUnits, shipRadius: collider.radiusUnits, shipSpeed: loadout.moveSpeedUnitsPerSecond, bulletSpeed: loadout.bulletSpeedUnitsPerSecond,
            invulnerableMs: ship.invulnerableRemainingMs, bombs: world.resources.get(SwarmState).bombs,
            limitX: Math.max(STILL, arena.halfWidthUnits - collider.radiusUnits), limitY: Math.max(STILL, arena.halfHeightUnits - collider.radiusUnits),
            threats: this.threats,
        };
    }

    private perceiveThreats(): void {
        const threats = this.threats, juggernautConfig = this.world.resources.get(SwarmConfig).bosses.juggernaut;
        threats.clear();
        this.liveBosses = 0;
        this.firstLiveBoss = undefined;
        this.enemies.stream(ENEMY_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, radii = cols.collider!, enemies = stores.enemy!, dashers = stores.dasher, juggernauts = stores.juggernaut, bosses = stores.boss;
            for (let i = start; i < end; i++) {
                const enemy = enemies.get(i) as Enemy;
                if (enemy.hitPoints <= 0) continue;
                const x = positions[i * POSITION_STRIDE + POSITION_X], y = positions[i * POSITION_STRIDE + POSITION_Y], radius = radii[i];
                const boss = bosses?.get(i) as Boss | undefined;
                if (boss !== undefined) {
                    this.liveBosses++;
                    this.firstLiveBoss ??= boss.kind;
                    const juggernaut = juggernauts?.get(i) as Juggernaut | undefined;
                    if (juggernaut !== undefined) this.addJuggernaut(entities[i], juggernaut, juggernautChargeSpeed(juggernautConfig, boss), x, y, radius, enemy.speedUnitsPerSecond);
                    else threats.addSeeker(entities[i], ThreatKind.Boss, x, y, radius, enemy.speedUnitsPerSecond);
                    continue;
                }
                const dasher = dashers?.get(i) as Dasher | undefined;
                if (dasher === undefined || dasher.phase === DasherPhase.Drifting) {
                    threats.addSeeker(entities[i], ThreatKind.Enemy, x, y, radius, enemy.speedUnitsPerSecond);
                    continue;
                }
                const lungeVx = dasher.lungeX * dasher.lungeSpeedUnitsPerSecond, lungeVy = dasher.lungeY * dasher.lungeSpeedUnitsPerSecond;
                if (dasher.phase === DasherPhase.WindingUp) threats.addMover(entities[i], ThreatKind.Enemy, x, y, radius, STILL, STILL, dasher.phaseRemainingMs, lungeVx, lungeVy);
                else threats.addMover(entities[i], ThreatKind.Enemy, x, y, radius, lungeVx, lungeVy, dasher.phaseRemainingMs, STILL, STILL);
            }
        });
        this.shots.stream(SHOT_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, radii = cols.collider!, shots = stores.shot!, velocities = stores.velocity!;
            for (let i = start; i < end; i++) {
                if ((shots.get(i) as EnemyShot).spent) continue;
                const velocity = velocities.get(i) as Velocity;
                const x = positions[i * POSITION_STRIDE + POSITION_X], y = positions[i * POSITION_STRIDE + POSITION_Y];
                threats.addMover(entities[i], ThreatKind.Shot, x, y, radii[i], velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, NEVER_MS, STILL, STILL);
            }
        });
    }

    private addJuggernaut(entity: number, juggernaut: Juggernaut, chargeSpeed: number, x: number, y: number, radius: number, advanceSpeed: number): void {
        const chargeVx = juggernaut.chargeX * chargeSpeed, chargeVy = juggernaut.chargeY * chargeSpeed;
        if (juggernaut.action === JuggernautAction.Telegraphing) this.threats.addMover(entity, ThreatKind.Boss, x, y, radius, STILL, STILL, juggernaut.actionRemainingMs, chargeVx, chargeVy);
        else if (juggernaut.action === JuggernautAction.Charging) this.threats.addMover(entity, ThreatKind.Boss, x, y, radius, chargeVx, chargeVy, NEVER_MS, STILL, STILL);
        else if (juggernaut.action === JuggernautAction.Recovering) this.threats.addMover(entity, ThreatKind.Boss, x, y, radius, STILL, STILL, NEVER_MS, STILL, STILL);
        else this.threats.addSeeker(entity, ThreatKind.Boss, x, y, radius, advanceSpeed);
    }
}
