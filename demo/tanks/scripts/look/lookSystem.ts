import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ClientGhosts, GhostOwner, InterpolatedGhost, NO_GHOST_OWNER, PredictionTick} from "@jsengine/engine/network";
import {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {Crate, isAlive, isExpired, isProtectedAt, Shell, Tank} from "../components";
import {directionIndexOf} from "../directions";
import {CrateEventsSystem} from "../fx/crateEventsSystem";
import {TankEventsSystem} from "../fx/tankEventsSystem";
import {TankJuiceSystem} from "../fx/tankJuiceSystem";
import {fineArtOf} from "../art/tanksArt";
import type {TanksArt} from "../art/tanksArt";
import {FineLook} from "./fineLook";
import {CrateLook, TankLook} from "./lookComponents";
import {TankImages, TREAD_PHASES} from "./tankImages";
import {CrateImages} from "./crateImages";
import {tankTintOf} from "./playerTints";
import {outlinedOf} from "./imageOutline";
import {tankKindAt} from "../tankKinds";
import {activePowerUpOf} from "../powerUps/powerUps";

const SHOWN = 1;
const HIDDEN = 0;
const ONE_HIT_POINT = 1;
const NO_DAMAGE = 0;
const NO_TIME = 0;
const NO_TINTS = 0;
const NO_RECOIL = 0;
const BLINK_PHASES = 2;
const DIM_PHASE = 0;
const NO_OFFSET = 0;
const WOBBLE_SIDES = 2;
const FIRST_WOBBLE_SIDE = 0;
const TANK_ROWS = {read: {tank: Tank, look: TankLook}, write: {sprite: Sprite}, optional: {interpolated: InterpolatedGhost, owner: GhostOwner}};
const CRATE_ROWS = {read: {crate: Crate, position: LocalPosition}, write: {look: CrateLook, sprite: Sprite}};
const SHELL_ROWS = {read: {shell: Shell}, write: {sprite: Sprite}};

function shown(sprite: Sprite, image: SpriteImage | undefined, tint: Color, opacity: number): typeof Unchanged | undefined {
    if (sprite.image === image && sprite.tint === tint && sprite.opacity === opacity) return Unchanged;
    sprite.image = image;
    sprite.tint = tint;
    sprite.opacity = opacity;
    return undefined;
}

export class LookSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, Sprite]);
    private _crates = this.createEntityQuery([Crate, CrateLook, LocalPosition, Sprite]);
    private _shells = this.createEntityQuery([Shell, Sprite]);
    private readonly _crateImages = new CrateImages();
    private readonly _outlines = new WeakMap<SpriteImage, Map<number, SpriteImage>>();
    private _images!: TankImages;
    private _fine!: FineLook;
    private _art: TanksArt | undefined;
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
        return [TankEventsSystem, CrateEventsSystem, TankJuiceSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._images = this.world.resources.getOrCreate(TankImages);
        this._fine = new FineLook(this.world);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._images.use(this._config.look);
        this._predictedTick = this.world.resources.getOrCreate(PredictionTick).tick;
        this._interpolatedTick = this.world.resources.tryGet(ClientGhosts)?.clockTick ?? this._predictedTick;
        this._art = fineArtOf(this.world);
        if (this._art !== undefined) this._fine.begin();
        this._tanks.stream(TANK_ROWS).consume(({tank, look, sprite, interpolated, owner}) => this.showTank(tank, look, sprite, interpolated === undefined ? this._predictedTick : this._interpolatedTick, owner?.connectionId ?? NO_GHOST_OWNER));
        this._crates.stream(CRATE_ROWS).consume(({crate, look, sprite, position}) => this.showCrate(crate.hitPoints, look, sprite, position.x, position.y));
        this._shells.stream(SHELL_ROWS).consume(({shell, sprite}) => shown(sprite, this._art === undefined ? sprite.image : this._fine.shell(this._art, this._config, shell), sprite.tint, isExpired(shell) ? HIDDEN : SHOWN));
        this._art?.warm();
    }

    private showTank(tank: Readonly<Tank>, look: Readonly<TankLook>, sprite: Sprite, shownTick: number, ownerId: number): typeof Unchanged | undefined {
        if (this._art !== undefined) return shown(sprite, this._fine.tank(this._art, this._config, tank, look, ownerId, activePowerUpOf(this._config, tank, shownTick)), Color.WHITE, this.tankOpacityOf(tank, look, shownTick));
        const direction = directionIndexOf(tank.heading), images = this._images, config = this._config, kind = tankKindAt(config, tank.kind);
        if (look.flashRemainingMs > NO_TIME) return shown(sprite, images.flash(kind.shape, direction), Color.WHITE, SHOWN);
        if (!isAlive(tank)) return shown(sprite, images.wreck(kind.shape, direction), Color.WHITE, SHOWN);
        const damage = Math.max(NO_DAMAGE, kind.hitPoints - tank.hitPoints);
        const treadPhase = Math.floor(look.treadTravelUnits / config.look.treadLinkUnits) % TREAD_PHASES;
        const image = images.facing(kind.shape, direction, tankTintOf(config, tank.playerNumber, tank.botStyle), damage, this.retractedBarrelPixels(look), treadPhase);
        const powerUp = activePowerUpOf(config, tank, shownTick);
        return shown(sprite, powerUp === undefined ? image : this.outlineOf(image, powerUp.tint), Color.WHITE, this.tankOpacityOf(tank, look, shownTick));
    }

    private tankOpacityOf(tank: Readonly<Tank>, look: Readonly<TankLook>, shownTick: number): number {
        if (!isAlive(tank) || look.flashRemainingMs > NO_TIME || !isProtectedAt(tank, shownTick)) return SHOWN;
        const feel = this._config.feel, protectionLeftMs = (tank.protectedUntilTick - shownTick) * this.world.loopTiming.tickDeltaMs;
        return Math.floor(protectionLeftMs / feel.blinkPeriodMs) % BLINK_PHASES === DIM_PHASE ? feel.blinkOpacity : SHOWN;
    }

    private outlineOf(image: SpriteImage, rgb: Color): SpriteImage {
        let byRgb = this._outlines.get(image);
        if (byRgb === undefined) {
            byRgb = new Map();
            this._outlines.set(image, byRgb);
        }
        let outlined = byRgb.get(rgb);
        if (outlined === undefined) {
            outlined = outlinedOf(image, rgb);
            byRgb.set(rgb, outlined);
        }
        return outlined;
    }

    private retractedBarrelPixels(look: Readonly<TankLook>): number {
        const recoil = this._config.feel.recoil;
        if (look.recoilRemainingMs <= NO_TIME || recoil.durationMs <= NO_TIME) return NO_RECOIL;
        return Math.ceil(recoil.barrelPixels * look.recoilRemainingMs / recoil.durationMs);
    }

    private showCrate(hitPoints: number, look: CrateLook, sprite: Sprite, x: number, y: number): typeof Unchanged | undefined {
        if (this._art !== undefined) return shown(sprite, this._fine.crate(this._art, this._config, hitPoints, look, x, y, this.wobbleOffsetOf(look)), Color.WHITE, SHOWN);
        const current = sprite.image;
        if (current === undefined) return Unchanged;
        const images = this._crateImages, rest = images.restOf(current), flashing = look.flashRemainingMs > NO_TIME;
        const face = flashing ? images.flashOf(rest) : rest, offset = this.wobbleOffsetOf(look);
        return shown(sprite, offset === NO_OFFSET ? face : images.shiftedOf(face, offset), flashing ? Color.WHITE : this.crateTintOf(hitPoints), SHOWN);
    }

    private wobbleOffsetOf(look: Readonly<CrateLook>): number {
        const wobble = this._config.feel.crateWobble;
        if (look.wobbleRemainingMs <= NO_TIME || wobble.stepMs <= NO_TIME) return NO_OFFSET;
        const step = Math.floor((wobble.durationMs - look.wobbleRemainingMs) / wobble.stepMs);
        return step % WOBBLE_SIDES === FIRST_WOBBLE_SIDE ? wobble.offsetPixels : -wobble.offsetPixels;
    }

    private crateTintOf(hitPoints: number): Color {
        const tints = this._config.crate.tintsByHitPoints;
        if (tints.length === NO_TINTS) return this._config.botTint;
        return tints[Math.min(tints.length, Math.max(ONE_HIT_POINT, hitPoints)) - ONE_HIT_POINT];
    }
}
