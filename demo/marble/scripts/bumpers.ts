import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {ease, Ease, lerpPackedRgb} from "@jsengine/engine/animation";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition} from "@jsengine/engine/translation";
import {EFFECTS_BUS} from "./audioBuses";
import {Bumper, Marble} from "./components";
import {fullEffectsShown} from "./effectsLevel";
import {MarbleAudioSystem} from "./marbleAudio";
import {startShake} from "./viewShake";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {Bumpers} from "../generated/config";
import {BoostPadSystem} from "./boostPads";

const SETTLED_MS = 0;
const WHOLE = 1;
const NO_DISTANCE = 0;
const ORIGIN_UNITS = 0;
const MARBLE_ROWS = {read: {position: LocalPosition, marble: Marble}, write: {velocity: Velocity}};
const BUMPER_ROWS = {write: {bumper: Bumper, mesh: RenderMesh}};

export class BumperSystem extends System {
    private readonly hits = new ContactEvents(this, [Marble], {others: [Bumper]});
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition, Velocity]);
    private readonly bumpers = this.createEntityQuery([Bumper, RenderMesh]);
    private _tuning!: Bumpers;
    private _bumperX = ORIGIN_UNITS;
    private _bumperZ = ORIGIN_UNITS;
    private _deltaMs = SETTLED_MS;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BoostPadSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleAudioSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.bumpers);
    }

    onUpdate(): void {
        const entered = this.hits.update().entered;
        if (this.world.resources.get(MarbleState).paused) return;
        this._tuning = this.world.resources.get(MarbleConfig).bumpers;
        for (let k = 0; k < entered.count; k++) this.kickFrom(entered.otherAt(k));
        this._deltaMs = this.world.time.deltaTimeMs;
        this.bumpers.stream(BUMPER_ROWS).consume(this.paint);
    }

    private kickFrom(bumperEntity: Entity): void {
        const entities = this.world.entityManager, bumper = entities.getComponent<Bumper>(bumperEntity, Bumper);
        const position = entities.getComponent<LocalPosition>(bumperEntity, LocalPosition);
        if (bumper === undefined || position === undefined) return;
        this._bumperX = position.x;
        this._bumperZ = position.z;
        this.marbles.stream(MARBLE_ROWS).consume(this.kick);
        if (fullEffectsShown(this.world)) bumper.flashRemainingMs = this._tuning.flashMs;
        const clip = this.world.resources.get(MarbleConfig).sounds.bumper;
        if (clip !== undefined) AudioOneShot.play(this.world, clip, {volume: this._tuning.volume, bus: EFFECTS_BUS});
        startShake(this.world, this._tuning.shake);
    }

    private readonly kick = ({position, marble, velocity}: {position: Readonly<Pick<LocalPosition, "x" | "z">>; marble: Readonly<Pick<Marble, "previousSpeedUnitsPerSecond">>; velocity: Velocity}): void => {
        const awayX = position.x - this._bumperX, awayZ = position.z - this._bumperZ, distance = Math.hypot(awayX, awayZ);
        if (distance === NO_DISTANCE) return;
        const normalX = awayX / distance, normalZ = awayZ / distance, tuning = this._tuning;
        const outward = velocity.xUnitsPerSecond * normalX + velocity.zUnitsPerSecond * normalZ;
        const kicked = Math.min(tuning.maxSpeedUnitsPerSecond, Math.max(tuning.kickUnitsPerSecond, marble.previousSpeedUnitsPerSecond * tuning.kickScale));
        velocity.xUnitsPerSecond += normalX * (kicked - outward);
        velocity.zUnitsPerSecond += normalZ * (kicked - outward);
    };

    private readonly paint = ({bumper, mesh}: {bumper: Bumper; mesh: RenderMesh}): typeof Unchanged | undefined => {
        const tuning = this._tuning;
        if (bumper.flashRemainingMs <= SETTLED_MS && mesh.color === tuning.color) return Unchanged;
        bumper.flashRemainingMs = Math.max(SETTLED_MS, bumper.flashRemainingMs - this._deltaMs);
        mesh.color = lerpPackedRgb(tuning.flashColor, tuning.color, ease(Ease.QuadOut, WHOLE - bumper.flashRemainingMs / tuning.flashMs));
        return undefined;
    };
}
