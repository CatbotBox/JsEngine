import type {World} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {EntityQuery} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {TankModel} from "../../generated/config";
import type {PowerUpKind, TanksConfig} from "../../generated/config";
import {BOT_TEAM, isAlive, NO_PLAYER, Tank} from "../components";
import type {Shell} from "../components";
import {directionIndexOf, headingToward} from "../directions";
import {seededNoiseOf} from "../seededNoise";
import {tankKindAt} from "../tankKinds";
import {FINE_TREAD_PHASES, RECOIL_STEPS} from "../art/tankArt";
import type {TankRim} from "../art/tankArt";
import {LINK_UNITS} from "../art/tankBlueprints";
import type {TanksArt} from "../art/tanksArt";
import {CRATE_VARIANTS} from "../art/propArt";
import {UNSEEN_VARIANT} from "./lookComponents";
import type {CrateLook, TankLook} from "./lookComponents";
import {tankTintOf} from "./playerTints";

const NO_TIME = 0;
const NO_DAMAGE = 0;
const NO_RIM: TankRim = {};
const OWN_RIM: TankRim = {rgb: Color.hex("#f2fbff")};
const SHELL_CORE_RGB = Color.hex("#ffffff");
const FRIENDLY_SHELL_RGB = Color.hex("#4fc8ff");
const HOSTILE_SHELL_RGB = Color.hex("#ff5a1e");
const VARIANT_SEED = 41;
const VARIANT_COLUMN_KEY = 1024;
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};

export class FineLook {
    private readonly _ownTanks: EntityQuery;
    private readonly _powerUpRims = new Map<number, TankRim>();
    private _localOwner = NO_GHOST_OWNER;
    private _localTeam: number | undefined;

    public constructor(private readonly _world: World) {
        this._ownTanks = new EntityQuery(_world, [Tank, GhostOwner]);
    }

    public begin(): void {
        this._localOwner = localGhostOwnerOf(this._world);
        this._localTeam = undefined;
        this._ownTanks.stream(OWN_ROWS).forEach(({tank, owner}) => {
            if (tank.playerNumber !== NO_PLAYER && owner.connectionId === this._localOwner) this._localTeam = tank.team;
        });
    }

    public tank(art: TanksArt, config: TanksConfig, tank: Readonly<Tank>, look: Readonly<TankLook>, ownerId: number, powerUpOrNone: PowerUpKind | undefined): SpriteImage {
        const isBot = tank.playerNumber === NO_PLAYER, model = isBot ? config.bot.styles[tank.botStyle]?.model ?? TankModel.Allrounder : TankModel.Allrounder;
        const isOwn = !isBot && ownerId === this._localOwner, direction = directionIndexOf(tank.heading);
        const images = art.tank(model, tankTintOf(config, tank.playerNumber, tank.botStyle), powerUpOrNone === undefined ? isOwn ? OWN_RIM : NO_RIM : this.powerUpRim(powerUpOrNone));
        if (look.flashRemainingMs > NO_TIME) return images.flash(direction);
        if (!isAlive(tank)) return images.wreck(direction);
        const recoil = config.feel.recoil, recoilStep = recoil.durationMs <= NO_TIME ? NO_TIME : Math.ceil(RECOIL_STEPS * Math.max(NO_TIME, look.recoilRemainingMs) / recoil.durationMs);
        const treadPhase = Math.floor(look.treadTravelUnits / LINK_UNITS * FINE_TREAD_PHASES) % FINE_TREAD_PHASES;
        return images.facing(direction, Math.max(NO_DAMAGE, tankKindAt(config, tank.kind).hitPoints - tank.hitPoints), recoilStep, treadPhase);
    }

    public crate(art: TanksArt, config: TanksConfig, hitPoints: number, look: CrateLook, x: number, y: number, wobbleSide: number): SpriteImage {
        if (look.variant === UNSEEN_VARIANT) look.variant = Math.floor(seededNoiseOf(VARIANT_SEED, Math.round(x) * VARIANT_COLUMN_KEY + Math.round(y), NO_TIME) * CRATE_VARIANTS);
        return art.crate(look.variant, Math.max(NO_DAMAGE, config.crate.tintsByHitPoints.length - hitPoints), wobbleSide, look.flashRemainingMs > NO_TIME);
    }

    public shell(art: TanksArt, config: TanksConfig, shell: Readonly<Shell>): SpriteImage {
        const direction = directionIndexOf(headingToward(shell.stepXUnits, shell.stepYUnits)), isFriendly = this._localTeam !== undefined && shell.team === this._localTeam && shell.team !== BOT_TEAM;
        return art.shell(direction, config.shell.radiusUnits * tankKindAt(config, shell.kind).shellRadiusMultiplier, SHELL_CORE_RGB, isFriendly ? FRIENDLY_SHELL_RGB : HOSTILE_SHELL_RGB);
    }

    private powerUpRim(powerUp: PowerUpKind): TankRim {
        let rim = this._powerUpRims.get(powerUp.tint);
        if (rim === undefined) {
            rim = {rgb: powerUp.tint, glows: true, ...(powerUp.shield ? {bubble: true} : {})};
            this._powerUpRims.set(powerUp.tint, rim);
        }
        return rim;
    }
}
