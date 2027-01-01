import {AudioMixer, AudioSystem} from "@jsengine/engine/audio";
import {MUSIC_BUS_NAME, MusicPlayer, MusicPlayerSystem} from "@jsengine/engine/audio/music";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {loadedSettingsOf} from "./loadedSettings";
import {EFFECTS_BUS} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopSettings, ShopState} from "../generated/resources";

const FULL_VOLUME = 1;
const PERCENT = 100;

function volumePercentOrUndefined({musicVolumePercent, soundVolumePercent}: ShopSettings, busName: string): number | undefined {
    if (busName === MUSIC_BUS_NAME) return musicVolumePercent;
    return busName === EFFECTS_BUS ? soundVolumePercent : undefined;
}

export class ShopAudioSystem extends ShopSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), MusicPlayerSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), AudioSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireResourceForUpdate(ShopSettings);
        this.requireResourceForUpdate(AudioMixer);
    }

    onUpdate(): void {
        this.followVolumeSettings();
        const music = this.world.resources.get(ShopConfig).music, state = this.world.resources.get(ShopState);
        const player = this.world.resources.getOrCreate(MusicPlayer);
        const track = state.phase === ShopPhase.Title ? music.title : music.shop;
        if (player.track !== track) player.track = track;
        player.fadeInMs = music.fadeInMs;
        player.fadeOutMs = music.fadeOutMs;
        player.duckFadeMs = music.duckFadeMs;
        player.duckVolume = state.paused ? music.pausedVolume : FULL_VOLUME;
    }

    private followVolumeSettings(): void {
        const settings = loadedSettingsOf(this.world);
        for (const bus of this.world.resources.get(AudioMixer).buses) {
            const percent = volumePercentOrUndefined(settings, bus.name);
            if (percent !== undefined && bus.volume !== percent / PERCENT) bus.volume = percent / PERCENT;
        }
    }
}
