import {AudioWhenNotLoaded, playVariedSound} from "@jsengine/engine/audio";
import type {VariedSound} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {asFloat32Array, Vec3} from "@jsengine/engine/math";
import {TanksConfig, TanksPhase} from "../../generated/resources";
import {soloPhaseOf} from "../flow/runPhases";

export const EFFECTS_BUS = "sfx";

const NO_FRAME = -1;
const NO_DISTANCE = 0;
const X = 0;
const Y = 1;
const USUAL_SIZE = 1;
const USUAL_PITCH = 1;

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
    private readonly _playedThisFrame = new Set<VariedSound>();
    private readonly _position = Vec3.alloc();
    private readonly _options: ShotOptions = {
        volume: USUAL_SIZE,
        pitch: USUAL_PITCH,
        bus: EFFECTS_BUS,
        position: undefined,
        minDistanceUnits: NO_DISTANCE,
        maxDistanceUnits: NO_DISTANCE,
        whenNotLoaded: AudioWhenNotLoaded.Skip,
    };
    private _frame = NO_FRAME;

    public playAt(world: World, sound: VariedSound, x: number, y: number, sizeFraction: number = USUAL_SIZE): void {
        const xyz = asFloat32Array(this._position);
        xyz[X] = x;
        xyz[Y] = y;
        this.play(world, sound, this._position, sizeFraction);
    }

    public playEverywhere(world: World, sound: VariedSound): void {
        this.play(world, sound, undefined);
    }

    public playInMenu(world: World, sound: VariedSound): void {
        this.start(world, sound, undefined);
    }

    private play(world: World, sound: VariedSound, positionOrUndefinedForFlat: Vec3 | undefined, sizeFraction: number = USUAL_SIZE): void {
        if (soloPhaseOf(world) !== TanksPhase.Title) this.start(world, sound, positionOrUndefinedForFlat, sizeFraction);
    }

    private start(world: World, sound: VariedSound, positionOrUndefinedForFlat: Vec3 | undefined, sizeFraction: number = USUAL_SIZE): void {
        if (!this.claimForThisFrame(world, sound)) return;
        const sounds = world.resources.get(TanksConfig).sounds, options = this._options;
        options.volume = sizeFraction;
        options.pitch = USUAL_PITCH / sizeFraction;
        options.position = positionOrUndefinedForFlat;
        options.minDistanceUnits = sounds.minDistanceUnits;
        options.maxDistanceUnits = sounds.maxDistanceUnits;
        playVariedSound(world, sound, options);
    }

    private claimForThisFrame(world: World, sound: VariedSound): boolean {
        const frame = world.time.frameCount, played = this._playedThisFrame;
        if (frame !== this._frame) {
            this._frame = frame;
            played.clear();
        }
        if (played.has(sound)) return false;
        played.add(sound);
        return true;
    }
}
