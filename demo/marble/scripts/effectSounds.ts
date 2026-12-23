import {playVariedSound} from "@jsengine/engine/audio";
import type {AudioOneShotOptions, VariedSound} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";
import {EFFECTS_BUS} from "./audioBuses";

const EFFECT_OPTIONS: AudioOneShotOptions = {bus: EFFECTS_BUS};

export function playEffect(world: World, sound: VariedSound): void {
    playVariedSound(world, sound, EFFECT_OPTIONS);
}
