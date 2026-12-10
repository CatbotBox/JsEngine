import type {AudioClip} from "@jsengine/engine/audio";
import {MusicPlayer} from "@jsengine/engine/audio/music";
import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MUSIC_BUS} from "./audioBuses";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import type {MarbleMusic} from "../generated/config";

const FULL_VOLUME = 1;

function wantedClipOf(state: MarbleState, music: MarbleMusic): AudioClip | undefined {
    switch (state.phase) {
        case MarblePhase.Title:
            return music.title;
        case MarblePhase.Starting:
            return undefined;
        default:
            return music.play;
    }
}

function duckedVolumeOf(state: MarbleState, music: MarbleMusic): number {
    if (state.paused) return music.pausedVolume;
    return state.phase === MarblePhase.Won ? music.resultsVolume : FULL_VOLUME;
}

export class MarbleMusicSystem extends System {
    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), music = this.world.resources.get(MarbleConfig).music;
        const player = this.world.resources.getOrCreate(MusicPlayer);
        player.bus = MUSIC_BUS;
        player.track = wantedClipOf(state, music);
        player.volume = FULL_VOLUME;
        player.fadeInMs = music.crossfadeMs;
        player.fadeOutMs = music.crossfadeMs;
        player.duckVolume = duckedVolumeOf(state, music);
        player.duckFadeMs = music.duckMs;
    }
}
