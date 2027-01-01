import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkClient, NetworkId} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import type {ParticleEffect} from "@jsengine/engine/particles";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Enemy} from "../enemies/enemyComponents";
import {HIDDEN_OPACITY, UNSEEN_COUNT} from "../componentConventions";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {isConnectedClient} from "../session";
import {playHitSounds} from "../audio/sounds";
import {ShipLookSystem} from "../player/shipLookSystem";
import {comboMultiplierOf} from "./killScoring";
import {HitFlashes} from "./hitFlashes";
import {presentKillPopup} from "./popups";
import {debrisTintOf} from "../looks/turningArt";

const NO_HITS = 0;
const SHIP_PLANE_Z = 0;
const ENEMY_ROWS = {read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}};
const ENEMY_ENTITY_ROWS = {includeEntity: true} as const;

export class EnemyLookSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, Sprite, LocalPosition, NetworkId]);
    private _hits = NO_HITS;
    private _explosion: ParticleEffect | undefined;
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
        const {feel, effects} = this.world.resources.get(SwarmConfig);
        this._explosion = effects.enemyExplosion;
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
            particlesOf(this.world).burst(this._explosion, position.x, position.y, SHIP_PLANE_Z, {color: debrisTintOf(this.world, entity)});
            presentKillPopup(this.world, enemy, this._multiplier, position.x, position.y);
            return undefined;
        });
        playHitSounds(this.world, this._hits);
    }
}
