import {AudioSource, AudioWhenNotLoaded} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";

export const EFFECTS_BUS = "sfx";

const SHOP_SOUND_OPTIONS: AudioClipPlayOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};

export function playShopSound(world: World, clipOrUndefined: AudioClip | undefined): void {
    if (clipOrUndefined !== undefined) AudioSource.playClip(world, clipOrUndefined, SHOP_SOUND_OPTIONS);
}
