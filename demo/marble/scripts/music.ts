import type {AudioClip} from "@jsengine/engine/audio";
import {MusicPlayer} from "@jsengine/engine/audio/music";
import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MUSIC_BUS} from "./audioBuses";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/resources";
import type {MarbleMusic} from "../generated/resources";
import {levelSetOf} from "./levelSets";

const FULL_VOLUME = 1;

function playClipOf(state: MarbleState, config: MarbleConfig): AudioClip | undefined {
    return config.levelSets[levelSetOf(config, state.levelIndex)]?.music ?? config.music.play;
}

function wantedClipOf(state: MarbleState, config: MarbleConfig): AudioClip | undefined {
    if (state.endingOpen) return config.music.title;
    switch (state.phase) {
        case MarblePhase.Title:
            return config.music.title;
        case MarblePhase.Starting:
            return undefined;
        default:
            return playClipOf(state, config);
    }
}

function duckedVolumeOf(state: MarbleState, music: MarbleMusic): number {
    if (state.paused) return music.pausedVolume;
    return state.phase === MarblePhase.Won && !state.endingOpen ? music.resultsVolume : FULL_VOLUME;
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
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig), music = config.music;
        const player = this.world.resources.getOrCreate(MusicPlayer);
        player.bus = MUSIC_BUS;
        player.track = wantedClipOf(state, config);
        player.volume = FULL_VOLUME;
        player.fadeInMs = music.crossfadeMs;
        player.fadeOutMs = music.crossfadeMs;
        player.duckVolume = duckedVolumeOf(state, music);
        player.duckFadeMs = music.duckMs;
    }
}
