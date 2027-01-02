import {playVariedSound} from "@jsengine/engine/audio";
import type {VariedSound} from "@jsengine/engine/audio";
import {shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import type {World} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {particlesOf} from "@jsengine/engine/particles";
import {JobLook} from "../../../generated/resources";
import type {StrikeLook} from "../../../generated/resources";
import {NOTHING_GAINED, StrikeResult} from "../jobComponents";
import type {Strike} from "../jobComponents";

const EFFECTS_DEPTH = 0.4;
const SILENT = 0;
const NORMAL = 1;

export interface Heard {
    readonly isOwn: boolean;
    readonly distanceUnits: number;
}

export function strikeLookOf({strikes}: JobLook, result: StrikeResult): StrikeLook {
    switch (result) {
        case StrikeResult.Good:
            return strikes.good;
        case StrikeResult.Perfect:
            return strikes.perfect;
    }
}

export function playHeard(world: World, sound: VariedSound, {isOwn, distanceUnits}: Heard, pitch: number = NORMAL): void {
    const {heardWithinUnits, othersVolume} = world.resources.get(JobLook).sounds;
    const volume = isOwn ? NORMAL : othersVolume * Math.max(SILENT, NORMAL - distanceUnits / heardWithinUnits);
    if (volume > SILENT) playVariedSound(world, sound, {volume, pitch});
}

export function playStrike(world: World, {x, y, result, gained}: Readonly<Strike>, heard: Heard, streak: number): void {
    const look = world.resources.get(JobLook), {effect, sound, shake, rumble, pitchEachStreak} = strikeLookOf(look, result);
    particlesOf(world).burst(effect, x, y, EFFECTS_DEPTH);
    playHeard(world, sound, heard, NORMAL + pitchEachStreak * Math.min(look.highestStreak, streak));
    if (gained !== NOTHING_GAINED) {
        particlesOf(world).burst(look.pieceEffect, x, y, EFFECTS_DEPTH);
        playHeard(world, look.sounds.pieceFreed, heard);
    }
    if (!heard.isOwn) return;
    shakeCamera(world, shake);
    rumbleEveryPad(world, rumble);
}
