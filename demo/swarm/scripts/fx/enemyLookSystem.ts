import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {NetworkClient, NetworkId} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Enemy} from "../enemies/enemyComponents";
import {HIDDEN_OPACITY, UNSEEN_COUNT} from "../componentConventions";
import {SwarmConfig, SwarmState} from "../../generated/config";
import {spawnExplosionAt} from "../combat/combatEffects";
import {isConnectedClient} from "../session";
import {playHitSounds} from "../audio/sounds";
import {ShipLookSystem} from "../player/shipLookSystem";
import {comboMultiplierOf} from "./killScoring";
import {HitFlashes} from "./hitFlashes";
import {presentKillPopup} from "./popups";
import {debrisTintOf} from "../looks/turningArt";

const NO_HITS = 0;
const ENEMY_ROWS = {read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}};
const ENEMY_ENTITY_ROWS = {includeEntity: true} as const;

export class EnemyLookSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, Sprite, LocalPosition, NetworkId]);
    private _hits = NO_HITS;
    private _buffer!: EntityCommandBuffer;
    private _flashes!: HitFlashes;
    private _flashMs = 0;
    private _multiplier = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        this._hits = NO_HITS;
        this._buffer = commandBufferOf(this.world);
        const feel = this.world.resources.get(SwarmConfig).feel;
        this._flashes = this.world.resources.getOrCreate(HitFlashes);
        this._flashMs = feel.hitFlashMs;
        this._multiplier = comboMultiplierOf(this.world.resources.get(SwarmState).combo, feel.combo);
        this._enemies.stream(ENEMY_ROWS, ENEMY_ENTITY_ROWS).consume(({entity, position, enemy, sprite}) => {
            const hitPoints = enemy.hitPoints, shown = enemy.shownHitPoints;
            if (hitPoints === shown) return Unchanged;
            enemy.shownHitPoints = hitPoints;
            if (shown === UNSEEN_COUNT) {
                if (hitPoints <= 0) sprite.opacity = HIDDEN_OPACITY;
                return undefined;
            }
            if (hitPoints >= shown) return undefined;
            this._hits++;
            if (hitPoints > 0) {
                this._flashes.flash(entity, sprite, this._flashMs);
                return undefined;
            }
            sprite.opacity = HIDDEN_OPACITY;
            spawnExplosionAt(this._buffer, this.world, position.x, position.y, debrisTintOf(this.world, entity));
            presentKillPopup(this.world, enemy, this._multiplier, position.x, position.y);
            return undefined;
        });
        playHitSounds(this.world, this._hits);
    }
}
