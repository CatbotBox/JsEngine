import {AudioSource} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions, AudioVoice} from "@jsengine/engine/audio";
import {PlaySessions, System} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MUSIC_BUS} from "./audioBuses";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import type {MarbleMusic} from "../generated/config";

const SILENT = 0;
const FULL_VOLUME = 1;
const INSTANT_FADE_STEP = 1;
const NO_FADE_MS = 0;
const NO_SESSIONS_ENDED = 0;
const MUSIC_PLAY_OPTIONS: AudioClipPlayOptions = {bus: MUSIC_BUS, volume: SILENT, loop: true};

class MusicLayer {
    public gain = SILENT;
    public targetGain = FULL_VOLUME;
    public sentGain = SILENT;
    public duckVolume = FULL_VOLUME;

    public constructor(public readonly clip: AudioClip, public readonly voice: AudioVoice) {
    }
}

function approached(current: number, target: number, maxStep: number): number {
    return current < target ? Math.min(target, current + maxStep) : Math.max(target, current - maxStep);
}

function fadeStepOf(deltaMs: number, fadeMs: number): number {
    return fadeMs > NO_FADE_MS ? deltaMs / fadeMs : INSTANT_FADE_STEP;
}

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
    private readonly _layers: MusicLayer[] = [];
    private _duckVolume = FULL_VOLUME;
    private _sessionsEnded = NO_SESSIONS_ENDED;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), music = this.world.resources.get(MarbleConfig).music;
        if (this.forgetVoicesAfterPlayStop() || this.world.resources.tryGet(HostCommands)?.player === undefined) return;
        this.follow(wantedClipOf(state, music));
        const deltaMs = this.world.time.deltaTimeMs;
        this._duckVolume = approached(this._duckVolume, duckedVolumeOf(state, music), fadeStepOf(deltaMs, music.duckMs));
        this.fadeLayers(fadeStepOf(deltaMs, music.crossfadeMs));
    }

    private forgetVoicesAfterPlayStop(): boolean {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this._sessionsEnded) return false;
        this._sessionsEnded = ended;
        this._layers.length = 0;
        this._duckVolume = FULL_VOLUME;
        return true;
    }

    private follow(wanted: AudioClip | undefined): void {
        let playing = false;
        for (const layer of this._layers) {
            const isWanted = layer.clip === wanted;
            layer.targetGain = isWanted ? FULL_VOLUME : SILENT;
            if (isWanted) playing = true;
        }
        if (!playing && wanted !== undefined) this._layers.push(new MusicLayer(wanted, AudioSource.playClip(this.world, wanted, MUSIC_PLAY_OPTIONS)));
    }

    private fadeLayers(fadeStep: number): void {
        for (let i = this._layers.length - 1; i >= 0; i--) {
            const layer = this._layers[i];
            layer.gain = approached(layer.gain, layer.targetGain, fadeStep);
            if (layer.gain === SILENT && layer.targetGain === SILENT) {
                AudioSource.stopClip(this.world, layer.voice);
                this._layers.splice(i, 1);
                continue;
            }
            if (layer.targetGain !== SILENT) layer.duckVolume = this._duckVolume;
            const gain = layer.gain * layer.duckVolume;
            if (gain === layer.sentGain) continue;
            AudioSource.setClipVolume(this.world, layer.voice, gain);
            layer.sentGain = gain;
        }
    }
}
