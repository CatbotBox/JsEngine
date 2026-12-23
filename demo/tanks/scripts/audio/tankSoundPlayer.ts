import {AudioOneShot, AudioWhenNotLoaded} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {asFloat32Array, Mulberry32Random, Vec3} from "@jsengine/engine/math";
import {TanksConfig, TanksPhase, VariedTankSound} from "../../generated/config";
import type {TankSound, TankSoundsConfig} from "../../generated/config";
import {soloPhaseOf} from "../flow/runPhases";

export const EFFECTS_BUS = "sfx";

const NO_FRAME = -1;
const NO_SEED = Number.NaN;
const NO_DISTANCE = 0;
const X = 0;
const Y = 1;
const UNJITTERED = 1;
const USUAL_SIZE = 1;
const SIGNED_SPAN = 2;
const SIGNED_OFFSET = 1;
const MAIN_CLIP = 0;
const NEXT_CLIP = 1;

interface ShotOptions {
    volume: number;
    pitch: number;
    bus: string;
    position: Vec3 | undefined;
    minDistanceUnits: number;
    maxDistanceUnits: number;
    whenNotLoaded: AudioWhenNotLoaded;
}

export class TankSoundPlayer extends Resource {
    private readonly _playedThisFrame = new Set<TankSound>();
    private readonly _position = Vec3.alloc();
    private readonly _options: ShotOptions = {
        volume: UNJITTERED,
        pitch: UNJITTERED,
        bus: EFFECTS_BUS,
        position: undefined,
        minDistanceUnits: NO_DISTANCE,
        maxDistanceUnits: NO_DISTANCE,
        whenNotLoaded: AudioWhenNotLoaded.Skip,
    };
    private readonly _lastTakes = new Map<TankSound, number>();
    private _random: Mulberry32Random | undefined;
    private _seed = NO_SEED;
    private _frame = NO_FRAME;

    public playAt(world: World, sound: TankSound, x: number, y: number, sizeFraction: number = USUAL_SIZE): void {
        const xyz = asFloat32Array(this._position);
        xyz[X] = x;
        xyz[Y] = y;
        this.play(world, sound, this._position, sizeFraction);
    }

    public playEverywhere(world: World, sound: TankSound): void {
        this.play(world, sound, undefined);
    }

    public playInMenu(world: World, sound: TankSound): void {
        this.start(world, sound, undefined);
    }

    private play(world: World, sound: TankSound, positionOrUndefinedForFlat: Vec3 | undefined, sizeFraction: number = USUAL_SIZE): void {
        if (soloPhaseOf(world) !== TanksPhase.Title) this.start(world, sound, positionOrUndefinedForFlat, sizeFraction);
    }

    private start(world: World, sound: TankSound, positionOrUndefinedForFlat: Vec3 | undefined, sizeFraction: number = USUAL_SIZE): void {
        const mainClip = sound.clip;
        if (mainClip === undefined || !this.claimForThisFrame(world, sound)) return;
        const sounds = world.resources.get(TanksConfig).sounds, options = this._options, random = this.randomOf(sounds);
        const clip = this.nextTake(sound, mainClip, random);
        options.volume = sound.volume * sizeFraction;
        options.pitch = (UNJITTERED + sound.pitchJitterFraction * (random.next() * SIGNED_SPAN - SIGNED_OFFSET)) / sizeFraction;
        options.position = positionOrUndefinedForFlat;
        options.minDistanceUnits = sounds.minDistanceUnits;
        options.maxDistanceUnits = sounds.maxDistanceUnits;
        AudioOneShot.play(world, clip, options);
    }

    private claimForThisFrame(world: World, sound: TankSound): boolean {
        const frame = world.time.frameCount, played = this._playedThisFrame;
        if (frame !== this._frame) {
            this._frame = frame;
            played.clear();
        }
        if (played.has(sound)) return false;
        played.add(sound);
        return true;
    }

    private nextTake(sound: TankSound, mainClip: AudioClip, random: Mulberry32Random): AudioClip {
        if (!(sound instanceof VariedTankSound)) return mainClip;
        const variations = sound.variations, lastTake = this._lastTakes.get(sound);
        const takes = variations.length + NEXT_CLIP;
        const take = lastTake === undefined ? MAIN_CLIP : (lastTake + NEXT_CLIP + Math.floor(random.next() * variations.length)) % takes;
        this._lastTakes.set(sound, take);
        return take === MAIN_CLIP ? mainClip : variations[take - NEXT_CLIP];
    }

    private randomOf(sounds: TankSoundsConfig): Mulberry32Random {
        if (this._random === undefined || sounds.randomSeed !== this._seed) {
            this._seed = sounds.randomSeed;
            this._random = new Mulberry32Random(sounds.randomSeed);
        }
        return this._random;
    }
}
