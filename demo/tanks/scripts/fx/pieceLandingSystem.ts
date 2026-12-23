import {TweenSpriteOpacity} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Lifetime, LifetimeSystem, MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {shardSizeFraction} from "../art/effectArt";
import {fineArtOf} from "../art/tanksArt";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {FlyingPiece, TanksEffect} from "../look/lookComponents";
import {FADED_OPACITY, TanksEffects} from "./effects";

const STILL = 0;
const NO_TIME = 0;
const PIECE_ROWS = {read: {lifetime: Lifetime, position: LocalPosition, effect: TanksEffect}, write: {piece: FlyingPiece, velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class PieceLandingSystem extends System {
    private _pieces = this.createEntityQuery([FlyingPiece, Lifetime, Velocity, LocalPosition, TanksEffect]);
    private _quietMs = NO_TIME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MotionSystem, LifetimeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._pieces);
    }

    onUpdate(): void {
        const {effects, sounds, feel} = this.world.resources.get(TanksConfig), buffer = commandBufferOf(this.world), player = this.world.resources.getOrCreate(TankSoundPlayer);
        const bursts = this.world.resources.getOrCreate(TanksEffects), raisesDust = fineArtOf(this.world) !== undefined;
        this._quietMs -= this.world.time.deltaTimeMs;
        this._pieces.stream(PIECE_ROWS, WITH_ENTITIES).consume(({entity, piece, lifetime, velocity, position, effect}) => {
            if (piece.landed || lifetime.remainingMs > piece.restMs) return Unchanged;
            piece.landed = true;
            velocity.xUnitsPerSecond = velocity.yUnitsPerSecond = STILL;
            if (lifetime.remainingMs > NO_TIME) TweenSpriteOpacity.start(buffer, entity, FADED_OPACITY, lifetime.remainingMs);
            if (raisesDust) bursts.spawnBursts(this.world, buffer, effects.randomSeed, effects.pieceLanding, position.x, position.y);
            if (this._quietMs > NO_TIME) return undefined;
            this._quietMs = feel.pieceLandingGapMs;
            player.playAt(this.world, sounds.pieceLanding, position.x, position.y, shardSizeFraction(effect.variant));
            return undefined;
        });
    }
}
