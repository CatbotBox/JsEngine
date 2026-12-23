import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {Vec} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents, PhysicsSettings, Trigger} from "@jsengine/engine/physics";
import type {ReadonlyContactList} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {EFFECTS_BUS} from "./audioBuses";
import {Marble} from "./components";
import {MarbleAudioSystem} from "./marbleAudio";
import {JumpPad} from "./pieceComponents";
import {burstSparkles} from "./effectsLevel";
import {startShake} from "./viewShake";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import type {JumpPads} from "../generated/config";
import {ConveyorSystem} from "./conveyors";

const NO_CONTACTS = 0;
const NO_HEIGHT = 0;
const ORIGIN_UNITS = 0;
const FALLEN_BELOW_UNITS = 0;
const TWICE = 2;
const MARBLE_ROWS = {read: {position: LocalPosition}, write: {velocity: Velocity}};

const Flight = {
    Grounded: "grounded",
    Leaving: "leaving",
    Airborne: "airborne",
} as const;

type Flight = typeof Flight[keyof typeof Flight];

interface MarbleRow {
    readonly position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>;
    readonly velocity: Velocity;
}

export class JumpPadSystem extends System {
    private readonly touches = new ContactEvents(this, [Marble], {others: [JumpPad]});
    private readonly supports = new ContactEvents(this, [Marble], {othersWithout: [Trigger]});
    private readonly pads = this.createEntityQuery([JumpPad]);
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity]);
    private readonly landing = {xUnits: ORIGIN_UNITS, yUnits: ORIGIN_UNITS, zUnits: ORIGIN_UNITS};
    private _tuning!: JumpPads;
    private _flight: Flight = Flight.Grounded;
    private _supported = false;
    private _launched = false;
    private _landed = false;
    private _padX = ORIGIN_UNITS;
    private _padY = ORIGIN_UNITS;
    private _padZ = ORIGIN_UNITS;
    private _padRadius = ORIGIN_UNITS;
    private _gravity = NO_HEIGHT;

    public get marbleInFlight(): boolean {
        return this._flight !== Flight.Grounded;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ConveyorSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleAudioSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.pads);
    }

    onUpdate(): void {
        const touches = this.touches.update(), supports = this.supports.update(), state = this.world.resources.get(MarbleState);
        if (state.paused) return;
        if (state.phase !== MarblePhase.Playing) {
            this._flight = Flight.Grounded;
            return;
        }
        const config = this.world.resources.get(MarbleConfig);
        this._tuning = config.jumpPads;
        this._supported = supports.entered.count + supports.stayed.count > NO_CONTACTS;
        this._landed = false;
        this.marbles.stream(MARBLE_ROWS).consume(this.followFlight);
        if (this._landed) this.land(config);
        this._gravity = -Vec.y(this.world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared);
        this.launchFrom(touches.entered, config);
        this.launchFrom(touches.stayed, config);
    }

    private readonly followFlight = ({position, velocity}: MarbleRow): void => {
        if (position.y < FALLEN_BELOW_UNITS) this._flight = Flight.Grounded;
        else if (this._flight === Flight.Leaving && !this._supported) this._flight = Flight.Airborne;
        else if (this._flight === Flight.Airborne && this._supported && Math.abs(velocity.yUnitsPerSecond) < this._tuning.landedBelowUnitsPerSecond) {
            this._flight = Flight.Grounded;
            this._landed = true;
            this.landing.xUnits = position.x;
            this.landing.yUnits = position.y;
            this.landing.zUnits = position.z;
        }
    };

    private land(config: MarbleConfig): void {
        const landing = this._tuning.landing;
        burstSparkles(this.world, landing.burst, this.landing);
        startShake(this.world, landing.shake);
        this.play(config.sounds.jumpLanding, landing.volume);
    }

    private launchFrom(touching: ReadonlyContactList, config: MarbleConfig): void {
        for (let k = 0; k < touching.count; k++) this.launch(touching.otherAt(k), config);
    }

    private launch(padEntity: Entity, config: MarbleConfig): void {
        const entities = this.world.entityManager, pad = entities.getComponent<JumpPad>(padEntity, JumpPad), position = entities.getComponent<LocalPosition>(padEntity, LocalPosition);
        if (pad === undefined || position === undefined) return;
        this._padX = position.x;
        this._padY = position.y;
        this._padZ = position.z;
        this._padRadius = pad.radiusUnits;
        this._launched = false;
        this.marbles.stream(MARBLE_ROWS).consume(this.throwUp);
        if (!this._launched) return;
        this._flight = Flight.Leaving;
        pad.springRemainingMs = this._tuning.springMs;
        this.landing.xUnits = this._padX;
        this.landing.yUnits = this._padY;
        this.landing.zUnits = this._padZ;
        burstSparkles(this.world, this._tuning.burst, this.landing);
        this.play(config.sounds.jump, this._tuning.volume);
    }

    private readonly throwUp = ({position, velocity}: MarbleRow): void => {
        const aboveUnits = position.y - this._padY, tuning = this._tuning;
        if (aboveUnits > tuning.touchHeightUnits || velocity.yUnitsPerSecond > tuning.landedBelowUnitsPerSecond) return;
        if (Math.hypot(position.x - this._padX, position.z - this._padZ) > this._padRadius) return;
        velocity.yUnitsPerSecond = Math.sqrt(TWICE * this._gravity * Math.max(NO_HEIGHT, tuning.apexUnits - aboveUnits));
        this._launched = true;
    };

    private play(clip: AudioClip | undefined, volume: number): void {
        if (clip !== undefined) AudioOneShot.play(this.world, clip, {volume, bus: EFFECTS_BUS});
    }
}
