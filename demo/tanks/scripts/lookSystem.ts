import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";
import {TanksConfig} from "../generated/config";
import {ALIVE, Crate, NO_PLAYER, Shell, StaticBlock, Tank} from "./components";
import {directionIndexOf} from "./directions";
import {isSpentShell} from "./shellFlightSystem";
import {TankImages} from "./tankImages";

const SHOWN = 1;
const HIDDEN = 0;
const FIRST_PLAYER = 1;
const ONE_HIT_POINT = 1;
const EXTENTS_PER_HALF_EXTENT = 2;
const TANK_ROWS = {read: {tank: Tank}, write: {sprite: Sprite}};
const CRATE_ROWS = {read: {crate: Crate}, write: {sprite: Sprite}};
const SHELL_ROWS = {read: {shell: Shell}, write: {sprite: Sprite}};
const BLOCK_ROWS = {read: {block: StaticBlock, collider: AABBCollider}, write: {sprite: Sprite}};

function shown(sprite: Sprite, image: SpriteImage | undefined, tint: number, opacity: number): typeof Unchanged | undefined {
    if (sprite.image === image && sprite.tint === tint && sprite.opacity === opacity) return Unchanged;
    sprite.image = image;
    sprite.tint = tint;
    sprite.opacity = opacity;
    return undefined;
}

export class LookSystem extends System {
    private _tanks = this.createEntityQuery([Tank, Sprite]);
    private _crates = this.createEntityQuery([Crate, Sprite]);
    private _shells = this.createEntityQuery([Shell, Sprite]);
    private _blocks = this.createEntityQuery([StaticBlock, AABBCollider, Sprite]);
    private _images!: TankImages;
    private _config!: TanksConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._images = this.world.resources.getOrCreate(TankImages);
    }

    onUpdate(): void {
        const config = this._config = this.world.resources.get(TanksConfig);
        this._tanks.stream(TANK_ROWS).consume(({tank, sprite}) => shown(sprite, this._images.facing(directionIndexOf(tank.heading)), this.tintOf(tank.playerNumber), tank.respawnRemainingTicks > ALIVE ? HIDDEN : SHOWN));
        this._crates.stream(CRATE_ROWS).consume(({crate, sprite}) => shown(sprite, sprite.image, this.crateTintOf(crate.hitPoints), SHOWN));
        this._shells.stream(SHELL_ROWS).consume(({shell, sprite}) => shown(sprite, sprite.image, sprite.tint, isSpentShell(shell, config.shell.wallBounces) ? HIDDEN : SHOWN));
        this._blocks.stream(BLOCK_ROWS).consume(({block, collider, sprite}) => {
            if (sprite.image !== undefined) return Unchanged;
            sprite.image = SpriteImage.solid(collider.halfExtentX * EXTENTS_PER_HALF_EXTENT, collider.halfExtentY * EXTENTS_PER_HALF_EXTENT, block.rgb);
            return undefined;
        });
    }

    private tintOf(playerNumber: number): number {
        const tints = this._config.playerTints;
        return playerNumber === NO_PLAYER || tints.length === 0 ? this._config.dummyTint : tints[(playerNumber - FIRST_PLAYER) % tints.length];
    }

    private crateTintOf(hitPoints: number): number {
        const tints = this._config.crate.tintsByHitPoints;
        if (tints.length === 0) return this._config.dummyTint;
        return tints[Math.min(tints.length, Math.max(ONE_HIT_POINT, hitPoints)) - ONE_HIT_POINT];
    }
}
