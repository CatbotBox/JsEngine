import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {isAlive, Tank} from "../components";
import {directionIndexOf, directionXOf, directionYOf} from "../directions";
import {TankLook, TankSighting, UNSEEN_POSITION} from "../look/lookComponents";
import {fineArtOf} from "../art/tanksArt";
import type {TanksArt} from "../art/tanksArt";
import {TanksEffects} from "./effects";
import {DecalKind, Decals} from "./decals";
import type {DecalPool} from "./decals";
import {effectStepMs} from "./effectClock";
import {tankKindAt} from "../tankKinds";
import {ShellEventsSystem} from "./shellEventsSystem";
import {ShotsFired} from "./shotsFired";
import {TankEventsSystem} from "./tankEventsSystem";

const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {look: TankLook}};
const LEFT = -1;
const RIGHT = 1;
const NO_MOVEMENT = 0;
const NO_TIME = 0;
const NO_SHOTS = 0;
const DUST_BEHIND_UNITS = 0.6;

export class TankJuiceSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, LocalPosition]);
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _treadMarks!: DecalPool;
    private _shots!: ShotsFired;
    private _art: TanksArt | undefined;
    private _stepMs = NO_TIME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankEventsSystem, ShellEventsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._treadMarks = this.world.resources.getOrCreate(Decals).of(DecalKind.TreadMark);
        this._shots = this.world.resources.getOrCreate(ShotsFired);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._stepMs = effectStepMs(this.world);
        this._art = fineArtOf(this.world);
        this._tanks.stream(TANK_ROWS).consume(({tank, position, look}) => {
            this.followTreads(tank, position.x, position.y, look);
            this.kickOnShot(tank, position.x, position.y, look);
            this.smokeWreck(tank, position.x, position.y, look);
        });
    }

    private smokeWreck(tank: Readonly<Tank>, x: number, y: number, look: TankLook): void {
        const smoke = this._config.effects.wreckSmoke;
        if (isAlive(tank) || look.sighting !== TankSighting.Destroyed) {
            look.smokeRemainingMs = smoke.firstDelayMs;
            return;
        }
        look.smokeRemainingMs -= this._stepMs;
        if (look.smokeRemainingMs > NO_TIME) return;
        look.smokeRemainingMs += Math.max(smoke.intervalMs, this._stepMs);
        const effects = this._config.effects;
        this.world.resources.get(TanksEffects).spawnBursts(this.world, this._buffer, effects.randomSeed, smoke.bursts, x, y, smoke.riseUnitsPerSecond);
    }

    private followTreads(tank: Readonly<Tank>, x: number, y: number, look: TankLook): void {
        const seen = !Number.isNaN(look.seenX), movedUnits = seen ? Math.hypot(x - look.seenX, y - look.seenY) : NO_MOVEMENT;
        const treads = this._config.effects.treadMarks;
        look.seenX = x;
        look.seenY = y;
        if (!isAlive(tank)) {
            look.seenX = look.seenY = UNSEEN_POSITION;
            return;
        }
        if (!seen || movedUnits > treads.maxStepUnits) {
            look.markX = x;
            look.markY = y;
            return;
        }
        look.treadTravelUnits += movedUnits;
        this.raiseDust(tank, x, y, movedUnits, look);
        if (Math.hypot(x - look.markX, y - look.markY) < treads.spacingUnits) return;
        look.markX = x;
        look.markY = y;
        const direction = directionIndexOf(tank.heading), forwardX = directionXOf(direction), forwardY = directionYOf(direction);
        this.markTread(x, y, forwardX, forwardY, LEFT, direction);
        this.markTread(x, y, forwardX, forwardY, RIGHT, direction);
    }

    private raiseDust(tank: Readonly<Tank>, x: number, y: number, movedUnits: number, look: TankLook): void {
        const effects = this._config.effects, dust = effects.treadDust;
        look.dustUnits += movedUnits;
        if (this._art === undefined || look.dustUnits < dust.spacingUnits) return;
        look.dustUnits = NO_MOVEMENT;
        const direction = directionIndexOf(tank.heading), back = effects.treadMarks.backOffsetUnits + DUST_BEHIND_UNITS;
        this.world.resources.get(TanksEffects).spawnBursts(this.world, this._buffer, effects.randomSeed, dust.bursts, x - directionXOf(direction) * back, y - directionYOf(direction) * back);
    }

    private markTread(x: number, y: number, forwardX: number, forwardY: number, side: number, direction: number): void {
        const treads = this._config.effects.treadMarks, sideUnits = side * treads.treadOffsetUnits;
        const markX = x - forwardY * sideUnits - forwardX * treads.backOffsetUnits;
        const markY = y + forwardX * sideUnits - forwardY * treads.backOffsetUnits;
        this._treadMarks.place(this.world, this._buffer, treads.decal, markX, markY, this._art?.treadMark(direction));
    }

    private kickOnShot(tank: Readonly<Tank>, x: number, y: number, look: TankLook): void {
        look.recoilRemainingMs = Math.max(NO_TIME, look.recoilRemainingMs - this._stepMs);
        const shots = this._shots;
        if (shots.count === NO_SHOTS || !isAlive(tank)) return;
        const direction = directionIndexOf(tank.heading), barrelUnits = this._config.tank.barrelLengthUnits * tankKindAt(this._config, tank.kind).barrelLengthMultiplier, recoil = this._config.feel.recoil;
        const muzzleX = x + directionXOf(direction) * barrelUnits, muzzleY = y + directionYOf(direction) * barrelUnits;
        for (let shot = 0; shot < shots.count; shot++) {
            if (Math.hypot(shots.xs[shot] - muzzleX, shots.ys[shot] - muzzleY) > recoil.shotMatchUnits) continue;
            look.recoilRemainingMs = recoil.durationMs;
            return;
        }
    }
}
