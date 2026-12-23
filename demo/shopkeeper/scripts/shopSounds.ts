import {AudioWhenNotLoaded, playVariedSound} from "@jsengine/engine/audio";
import type {AudioOneShotOptions, VariedSound} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";

export const EFFECTS_BUS = "sfx";

const SHOP_SOUND_OPTIONS: AudioOneShotOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};

export function playShopSound(world: World, sound: VariedSound): void {
    playVariedSound(world, sound, SHOP_SOUND_OPTIONS);
}
