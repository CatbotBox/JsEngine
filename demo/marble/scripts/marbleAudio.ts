import {PlaySessions, System} from "@jsengine/engine/core";
import {AudioOneShot, AudioSource, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioClip, AudioVoice} from "@jsengine/engine/audio";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents, Trigger} from "@jsengine/engine/physics";
import {EFFECTS_BUS} from "./audioBuses";
import {Bumper, Marble, Wall} from "./components";
import {fractionBetween} from "./fractions";
import {rumbleOnBump} from "./rumble";
import {shakeOnBump} from "./viewShake";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {BumpSound, MarbleSounds, RollSound} from "../generated/config";

const SILENT = 0;
const FULL = 1;
const NO_SESSIONS_ENDED = 0;
const AUDIBLE_CHANGE = 0.02;
const FIRST_TAKE = 0;
const LOOPING = {volume: SILENT, loop: true, bus: EFFECTS_BUS};
const MARBLE_ROWS = {read: {velocity: Velocity}, write: {marble: Marble}};

export class MarbleAudioSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, Velocity]);
    private readonly supports = new ContactEvents(this, [Marble], {othersWithout: [Wall, Trigger, Bumper]});
    private readonly walls = new ContactEvents(this, [Marble], {others: [Wall]});
    private rollVoice: AudioVoice = NO_AUDIO_VOICE;
    private rollVolume = SILENT;
    private rollPitch = FULL;
    private sessionsEnded = NO_SESSIONS_ENDED;
    private bumpTake = FIRST_TAKE;
    private _speed = SILENT;
    private _impact = SILENT;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig);
        this.forgetVoiceAfterPlayStop();
        const rolling = this.supports.update(), bumped = this.walls.update().entered.count > 0;
        const grounded = rolling.entered.count + rolling.stayed.count > 0 && !this.world.resources.get(MarbleState).paused;
        this._speed = SILENT;
        this._impact = SILENT;
        this.marbles.stream(MARBLE_ROWS).consume(this.measure);
        if (bumped) {
            this.bump(config.bump, this._impact, config.sounds);
            rumbleOnBump(this.world, this._impact);
            shakeOnBump(this.world, this._impact);
        }
        this.roll(config.roll, grounded ? this._speed : SILENT, config.sounds.roll);
    }

    private readonly measure = ({velocity, marble}: {velocity: Readonly<Velocity>; marble: Marble}): void => {
        const now = Math.hypot(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond);
        this._impact = Math.max(this._impact, marble.previousSpeedUnitsPerSecond - now);
        this._speed = Math.max(this._speed, now);
        marble.previousSpeedUnitsPerSecond = now;
    };

    private bump(bump: BumpSound, impact: number, sounds: MarbleSounds): void {
        const loudness = fractionBetween(impact, bump.minImpactUnitsPerSecond, bump.fullVolumeImpactUnitsPerSecond);
        if (loudness === SILENT) return;
        const clip = this.bumpTake === FIRST_TAKE ? sounds.bump : sounds.bumpVariations[this.bumpTake - 1];
        this.bumpTake = (this.bumpTake + 1) % (sounds.bumpVariations.length + 1);
        if (clip !== undefined) AudioOneShot.play(this.world, clip, {volume: bump.volume * loudness, bus: EFFECTS_BUS});
    }

    private roll(roll: RollSound, speed: number, clip: AudioClip | undefined): void {
        if (clip === undefined) return;
        if (this.rollVoice === NO_AUDIO_VOICE) {
            if (!this.marbles.hasEntity()) return;
            this.rollVoice = AudioSource.playClip(this.world, clip, LOOPING);
            this.rollVolume = SILENT;
            this.rollPitch = FULL;
        }
        const pace = fractionBetween(speed, SILENT, roll.fullVolumeSpeedUnitsPerSecond);
        const volume = roll.volume * pace, pitch = roll.slowPitch + (roll.fastPitch - roll.slowPitch) * pace;
        if (Math.abs(volume - this.rollVolume) >= AUDIBLE_CHANGE || (volume === SILENT && this.rollVolume !== SILENT)) {
            AudioSource.setClipVolume(this.world, this.rollVoice, volume);
            this.rollVolume = volume;
        }
        if (Math.abs(pitch - this.rollPitch) >= AUDIBLE_CHANGE) {
            AudioSource.setClipPitch(this.world, this.rollVoice, pitch);
            this.rollPitch = pitch;
        }
    }

    private forgetVoiceAfterPlayStop(): void {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this.sessionsEnded) return;
        this.sessionsEnded = ended;
        this.rollVoice = NO_AUDIO_VOICE;
    }
}
