import {WHITE_RGB} from "@jsengine/engine/rendering";
import {commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, PhysicsWorld, SphereCollider} from "@jsengine/engine/physics";
import {LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {Bullet, Explosive, Needle} from "./combatComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {presentsEffects} from "../session";
import {playBurstSound, playHitSounds} from "../audio/sounds";
import {KillCause, scoreKill} from "../fx/killScoring";
import {armourOf, liveEnemyOf, removeEnemy, woundEnemy} from "./enemyDamage";
import {spawnExplosionAt} from "./combatEffects";

const MIN_HIT_DAMAGE = 1;
const HIT_ROWS = {read: {collider: SphereCollider, localToWorld: LocalToWorld}, write: {bullet: Bullet}, optional: {needle: Needle, explosive: Explosive}};

export class BulletHitSystem extends System {
    private _bullets = this.createEntityQuery([Bullet, SphereCollider, LocalToWorld]);
    private _hitsThisFrame = 0;
    private readonly _explosionXs: number[] = [];
    private readonly _explosionYs: number[] = [];
    private readonly _explosionZs: number[] = [];
    private readonly _explosionRadii: number[] = [];
    private readonly _explosionDamages: number[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._bullets);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const physics = this.world.resources.get(PhysicsWorld);
        const buffer = commandBufferOf(this.world);
        this._hitsThisFrame = 0;
        this._explosionXs.length = 0;
        this._bullets.stream(HIT_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const radii = cols.collider!, matrices = cols.localToWorld!, bullets = stores.bullet!, needles = stores.needle, explosives = stores.explosive;
            for (let i = start; i < end; i++) {
                const bullet = bullets.get(i) as Bullet;
                if (bullet.remainingDamage <= 0) continue;
                const m = i << MAT4_FLOATS_SHIFT;
                const x = matrices[m + MAT4_TRANSLATION_X], y = matrices[m + MAT4_TRANSLATION_Y], z = matrices[m + MAT4_TRANSLATION_Z];
                const touching = physics.overlapSphere(x, y, z, radii[i]);
                this.damageTouching(state, buffer, physics, bullet, needles?.get(i) as Needle | undefined, touching);
                if (bullet.remainingDamage > 0) continue;
                buffer.destroyEntity(entities[i]);
                const explosive = explosives?.get(i) as Explosive | undefined;
                if (explosive !== undefined) this.queueExplosion(x, y, z, explosive);
            }
        });
        for (let i = 0; i < this._explosionXs.length; i++) this.explode(state, buffer, physics, i);
        if (presentsEffects(this.world)) playHitSounds(this.world, this._hitsThisFrame);
    }

    private queueExplosion(x: number, y: number, z: number, explosive: Explosive): void {
        const index = this._explosionXs.length;
        this._explosionXs.push(x);
        this._explosionYs[index] = y;
        this._explosionZs[index] = z;
        this._explosionRadii[index] = explosive.radiusUnits;
        this._explosionDamages[index] = explosive.damage;
    }

    private explode(state: SwarmState, buffer: EntityCommandBuffer, physics: PhysicsWorld, index: number): void {
        const x = this._explosionXs[index], y = this._explosionYs[index], damage = this._explosionDamages[index];
        const touching = physics.overlapSphere(x, y, this._explosionZs[index], this._explosionRadii[index]);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy !== undefined) this.damage(state, buffer, entity, enemy, damage);
        }
        if (!presentsEffects(this.world)) return;
        spawnExplosionAt(buffer, this.world, x, y, WHITE_RGB);
        playBurstSound(this.world);
    }

    private damageTouching(state: SwarmState, buffer: EntityCommandBuffer, physics: PhysicsWorld, bullet: Bullet, needle: Needle | undefined, touching: number): void {
        const hits = physics.hits;
        for (let k = 0; k < touching && bullet.remainingDamage > 0; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            if (needle === undefined) {
                const armour = armourOf(enemy);
                const dealt = this.damage(state, buffer, entity, enemy, bullet.remainingDamage);
                bullet.remainingDamage -= Math.ceil(dealt / enemy.damageTakenMultiplier) + armour;
                continue;
            }
            if (needle.hitEnemies.includes(entity)) continue;
            needle.hitEnemies.push(entity);
            this.damage(state, buffer, entity, enemy, bullet.remainingDamage);
            bullet.remainingDamage -= needle.damageLossPerHit;
        }
    }

    private damage(state: SwarmState, buffer: EntityCommandBuffer, entity: Entity, enemy: Enemy, damage: number): number {
        const dealt = Math.min(Math.max(MIN_HIT_DAMAGE, damage - armourOf(enemy)) * enemy.damageTakenMultiplier, enemy.hitPoints);
        enemy.hitPoints -= dealt;
        this._hitsThisFrame++;
        if (enemy.hitPoints > 0) {
            woundEnemy(this.world, entity, enemy);
            return dealt;
        }
        scoreKill(this.world, state, entity, enemy, KillCause.Shot);
        removeEnemy(buffer, this.world, entity, enemy);
        return dealt;
    }
}
