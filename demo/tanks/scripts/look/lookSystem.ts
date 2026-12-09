import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ClientGhosts, InterpolatedGhost, PredictionTick} from "@jsengine/engine/network";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {TanksConfig} from "../../generated/config";
import {Crate, isAlive, isExpired, isProtectedAt, Shell, Tank} from "../components";
import {directionIndexOf} from "../directions";
import {CrateEventsSystem} from "../fx/crateEventsSystem";
import {TankEventsSystem} from "../fx/tankEventsSystem";
import {CrateLook, TankLook} from "./lookComponents";
import {TankImages} from "./tankImages";
import {silhouetteOf} from "./pixelCanvas";
import {tankTintOf} from "./playerTints";

const SHOWN = 1;
const HIDDEN = 0;
const ONE_HIT_POINT = 1;
const NO_TIME = 0;
const NO_TINTS = 0;
const BLINK_PHASES = 2;
const DIM_PHASE = 0;
const TANK_ROWS = {read: {tank: Tank, look: TankLook}, write: {sprite: Sprite}, optional: {interpolated: InterpolatedGhost}};
const CRATE_ROWS = {read: {crate: Crate, look: CrateLook}, write: {sprite: Sprite}};
const SHELL_ROWS = {read: {shell: Shell}, write: {sprite: Sprite}};

function shown(sprite: Sprite, image: SpriteImage | undefined, tint: number, opacity: number): typeof Unchanged | undefined {
    if (sprite.image === image && sprite.tint === tint && sprite.opacity === opacity) return Unchanged;
    sprite.image = image;
    sprite.tint = tint;
    sprite.opacity = opacity;
    return undefined;
}

export class LookSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, Sprite]);
    private _crates = this.createEntityQuery([Crate, CrateLook, Sprite]);
    private _shells = this.createEntityQuery([Shell, Sprite]);
    private readonly _crateImages = new WeakMap<SpriteImage, SpriteImage>();
    private readonly _crateFlashes = new WeakMap<SpriteImage, SpriteImage>();
    private _images!: TankImages;
    private _config!: TanksConfig;
    private _predictedTick = 0;
    private _interpolatedTick = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankEventsSystem, CrateEventsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._images = this.world.resources.getOrCreate(TankImages);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._images.use(this._config.look);
        this._predictedTick = this.world.resources.getOrCreate(PredictionTick).tick;
        this._interpolatedTick = this.world.resources.tryGet(ClientGhosts)?.clockTick ?? this._predictedTick;
        this._tanks.stream(TANK_ROWS).consume(({tank, look, sprite, interpolated}) => this.showTank(tank, look, sprite, interpolated === undefined ? this._predictedTick : this._interpolatedTick));
        this._crates.stream(CRATE_ROWS).consume(({crate, look, sprite}) => this.showCrate(crate.hitPoints, look, sprite));
        this._shells.stream(SHELL_ROWS).consume(({shell, sprite}) => shown(sprite, sprite.image, sprite.tint, isExpired(shell) ? HIDDEN : SHOWN));
    }

    private showTank(tank: Readonly<Tank>, look: Readonly<TankLook>, sprite: Sprite, shownTick: number): typeof Unchanged | undefined {
        const direction = directionIndexOf(tank.heading), images = this._images;
        if (look.flashRemainingMs > NO_TIME) return shown(sprite, images.flash(direction), WHITE_RGB, SHOWN);
        if (!isAlive(tank)) return shown(sprite, images.wreck(direction), WHITE_RGB, SHOWN);
        const feel = this._config.feel, protectionLeftMs = (tank.protectedUntilTick - shownTick) * this.world.loopTiming.tickDeltaMs;
        const opacity = isProtectedAt(tank, shownTick) && Math.floor(protectionLeftMs / feel.blinkPeriodMs) % BLINK_PHASES === DIM_PHASE ? feel.blinkOpacity : SHOWN;
        return shown(sprite, images.facing(direction, tankTintOf(this._config, tank.playerNumber, tank.botStyle)), WHITE_RGB, opacity);
    }

    private showCrate(hitPoints: number, look: Readonly<CrateLook>, sprite: Sprite): typeof Unchanged | undefined {
        const current = sprite.image;
        if (current === undefined) return Unchanged;
        const rest = this._crateImages.get(current) ?? current;
        if (look.flashRemainingMs > NO_TIME) return shown(sprite, this.flashOf(rest), WHITE_RGB, SHOWN);
        return shown(sprite, rest, this.crateTintOf(hitPoints), SHOWN);
    }

    private flashOf(rest: SpriteImage): SpriteImage {
        let flash = this._crateFlashes.get(rest);
        if (flash !== undefined) return flash;
        flash = silhouetteOf(rest, WHITE_RGB);
        this._crateFlashes.set(rest, flash);
        this._crateImages.set(flash, rest);
        return flash;
    }

    private crateTintOf(hitPoints: number): number {
        const tints = this._config.crate.tintsByHitPoints;
        if (tints.length === NO_TINTS) return this._config.botTint;
        return tints[Math.min(tints.length, Math.max(ONE_HIT_POINT, hitPoints)) - ONE_HIT_POINT];
    }
}
