import {AudioMixer, AudioSource} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions, AudioVoice} from "@jsengine/engine/audio";
import {NetworkRoles, PlaySessions, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Boss} from "../bosses/bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {MusicConfig} from "../../generated/config";
import {ShipContactSystem} from "../combat/shipContactSystem";

export const MUSIC_BUS = "music";

const SILENT = 0;
const FULL_VOLUME = 1;
const NOT_PAUSED = 0;
const FULLY_PAUSED = 1;
const INSTANT_FADE_STEP = 1;
const NO_FADE_MS = 0;
const NO_SESSIONS_ENDED = 0;
const NO_HIT_POINTS = 0;
const MUSIC_PLAY_OPTIONS: AudioClipPlayOptions = {bus: MUSIC_BUS, volume: SILENT, loop: true};
const BOSS_ROWS = {read: {enemy: Enemy}};

class MusicLayer {
    public gain = SILENT;
    public targetGain = FULL_VOLUME;
    public sentGain = SILENT;

    public constructor(public readonly clip: AudioClip, public readonly voice: AudioVoice, public fadeMs: number) {
    }
}

function approached(current: number, target: number, maxStep: number): number {
    return current < target ? Math.min(target, current + maxStep) : Math.max(target, current - maxStep);
}

function fadeStepOf(deltaMs: number, fadeMs: number): number {
    return fadeMs > NO_FADE_MS ? deltaMs / fadeMs : INSTANT_FADE_STEP;
}

export class SwarmMusicSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private readonly _layers: MusicLayer[] = [];
    private _pauseAmount = NOT_PAUSED;
    private _sessionsEnded = NO_SESSIONS_ENDED;
    private _bossAlive = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), music = this.world.resources.get(SwarmConfig).music;
        this.applyVolume(music.volume);
        if (this.forgetVoicesAfterPlayStop() || this.world.resources.tryGet(HostCommands)?.player === undefined) return;
        const fadeOutMs = state.phase === SwarmPhase.GameOver ? music.gameOverFadeMs : music.crossfadeMs;
        this.follow(this.wantedClip(state, music), fadeOutMs, music.crossfadeMs);
        const deltaMs = this.world.time.deltaTimeMs;
        this._pauseAmount = approached(this._pauseAmount, state.paused ? FULLY_PAUSED : NOT_PAUSED, fadeStepOf(deltaMs, music.pauseDuckMs));
        this.fadeLayers(deltaMs, FULL_VOLUME + (music.pausedVolume - FULL_VOLUME) * this._pauseAmount);
    }

    private applyVolume(volume: number): void {
        const buses = this.world.resources.tryGet(AudioMixer)?.buses;
        if (buses === undefined) return;
        for (const bus of buses) if (bus.name === MUSIC_BUS && bus.volume !== volume) bus.volume = volume;
    }

    private forgetVoicesAfterPlayStop(): boolean {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this._sessionsEnded) return false;
        this._sessionsEnded = ended;
        this._layers.length = 0;
        this._pauseAmount = NOT_PAUSED;
        return true;
    }

    private wantedClip(state: SwarmState, music: MusicConfig): AudioClip | undefined {
        switch (state.phase) {
            case SwarmPhase.Title:
                return music.title;
            case SwarmPhase.GameOver:
                return undefined;
            default:
                return this.bossAlive() ? music.boss : music.gameplay;
        }
    }

    private bossAlive(): boolean {
        this._bossAlive = false;
        this._bosses.stream(BOSS_ROWS).consume(({enemy}) => {
            if (enemy.hitPoints > NO_HIT_POINTS) this._bossAlive = true;
        });
        return this._bossAlive;
    }

    private follow(wanted: AudioClip | undefined, fadeOutMs: number, fadeInMs: number): void {
        let playing = false;
        for (const layer of this._layers) {
            const isWanted = layer.clip === wanted;
            layer.targetGain = isWanted ? FULL_VOLUME : SILENT;
            layer.fadeMs = isWanted ? fadeInMs : fadeOutMs;
            if (isWanted) playing = true;
        }
        if (!playing && wanted !== undefined) this._layers.push(new MusicLayer(wanted, AudioSource.playClip(this.world, wanted, MUSIC_PLAY_OPTIONS), fadeInMs));
    }

    private fadeLayers(deltaMs: number, duckVolume: number): void {
        for (let i = this._layers.length - 1; i >= 0; i--) {
            const layer = this._layers[i];
            layer.gain = approached(layer.gain, layer.targetGain, fadeStepOf(deltaMs, layer.fadeMs));
            if (layer.gain === SILENT && layer.targetGain === SILENT) {
                AudioSource.stopClip(this.world, layer.voice);
                this._layers.splice(i, 1);
                continue;
            }
            const gain = layer.gain * duckVolume;
            if (gain === layer.sentGain) continue;
            AudioSource.setClipVolume(this.world, layer.voice, gain);
            layer.sentGain = gain;
        }
    }
}
