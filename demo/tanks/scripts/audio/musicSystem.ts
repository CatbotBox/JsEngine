import {AudioSource, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions, AudioVoice} from "@jsengine/engine/audio";
import {BeforeTranslationSystemGroup, NetworkRoles, PlaySessions, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/config";
import type {TanksMusicConfig} from "../../generated/config";
import {NO_PLAYER, Tank, TankRound} from "../components";
import {botTeamKillsToWinOf, playerKillsToWinOf} from "../campaign";
import {isVersus, playsCampaign} from "../session";
import {activeScenePathOf, TITLE_SCENE_FILE} from "../flow/runPhases";

export const MUSIC_BUS = "music";

const SILENT = 0;
const FULL_VOLUME = 1;
const NOT_DUCKED = 0;
const FULLY_DUCKED = 1;
const INSTANT_FADE_STEP = 1;
const NO_FADE_MS = 0;
const NO_SESSIONS_ENDED = 0;
const NO_KILLS = 0;
const LOOP_PLAY_OPTIONS: AudioClipPlayOptions = {bus: MUSIC_BUS, volume: SILENT, loop: true};
const TANK_ROWS = {read: {tank: Tank}};
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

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

function duckedVolume(duckAmount: number, duckedTo: number): number {
    return FULL_VOLUME + (duckedTo - FULL_VOLUME) * duckAmount;
}

export class TanksMusicSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _ownedTanks = this.createEntityQuery([Tank, GhostOwner]);
    private _rounds = this.createEntityQuery([TankRound]);
    private readonly _layers: MusicLayer[] = [];
    private _wantedLoop: AudioClip | undefined;
    private _wantedSting: AudioClip | undefined;
    private _fadeOutMs = NO_FADE_MS;
    private _playedSting: AudioClip | undefined;
    private _stingVoice: AudioVoice = NO_AUDIO_VOICE;
    private _stingSentGain = SILENT;
    private _pauseAmount = NOT_DUCKED;
    private _stingDuckAmount = NOT_DUCKED;
    private _sessionsEnded = NO_SESSIONS_ENDED;
    private _playerKills = NO_KILLS;
    private _botKills = NO_KILLS;
    private _winner = NO_PLAYER;
    private _ownPlayer = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireResourceForUpdate(TanksState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), music = this.world.resources.get(TanksConfig).music;
        if (this.forgetVoicesAfterPlayStop() || this.world.resources.tryGet(HostCommands)?.player === undefined) return;
        if (playsCampaign(this.world)) this.followRun(state, music);
        else this.followOnlineMatch(music);
        this.follow(this._wantedLoop, this._fadeOutMs, music.crossfadeMs);
        this.playStingOnChange(music);
        const deltaMs = this.world.time.deltaTimeMs;
        this._pauseAmount = approached(this._pauseAmount, state.paused ? FULLY_DUCKED : NOT_DUCKED, fadeStepOf(deltaMs, music.pauseDuckMs));
        this._stingDuckAmount = approached(this._stingDuckAmount, this._wantedSting === undefined ? NOT_DUCKED : FULLY_DUCKED, fadeStepOf(deltaMs, music.stingDuckMs));
        const pauseVolume = duckedVolume(this._pauseAmount, music.pausedVolume);
        this.fadeLayers(deltaMs, pauseVolume * duckedVolume(this._stingDuckAmount, music.stingDuckVolume));
        this.sendStingGain(pauseVolume * music.stingVolume);
    }

    private forgetVoicesAfterPlayStop(): boolean {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this._sessionsEnded) return false;
        this._sessionsEnded = ended;
        this._layers.length = 0;
        this._playedSting = undefined;
        this._stingVoice = NO_AUDIO_VOICE;
        this._pauseAmount = this._stingDuckAmount = NOT_DUCKED;
        return true;
    }

    private followRun(state: TanksState, music: TanksMusicConfig): void {
        this._fadeOutMs = music.crossfadeMs;
        this._wantedSting = undefined;
        switch (state.phase) {
            case TanksPhase.Title:
                this._wantedLoop = music.title;
                return;
            case TanksPhase.StageClear:
                this._wantedLoop = this.heldBattleTrack(music);
                this._wantedSting = music.stageClearSting;
                return;
            case TanksPhase.Victory:
                this.endRun(music, music.stageClearSting);
                return;
            case TanksPhase.GameOver:
                this.endRun(music, music.gameOverSting);
                return;
            default:
                this._wantedLoop = this.battleTrack(music);
        }
    }

    private endRun(music: TanksMusicConfig, sting: AudioClip | undefined): void {
        this._wantedLoop = undefined;
        this._wantedSting = sting;
        this._fadeOutMs = music.gameOverFadeMs;
    }

    private followOnlineMatch(music: TanksMusicConfig): void {
        this._fadeOutMs = music.crossfadeMs;
        this._wantedSting = undefined;
        const scene = activeScenePathOf(this.world);
        if (scene === undefined || scene === TITLE_SCENE_FILE) {
            this._wantedLoop = music.title;
            return;
        }
        const winner = this.roundWinner();
        if (winner === NO_PLAYER) {
            this._wantedLoop = this.battleTrack(music);
            return;
        }
        this._wantedLoop = this.heldBattleTrack(music);
        const ownPlayer = this.ownPlayer();
        this._wantedSting = ownPlayer === NO_PLAYER || ownPlayer === winner ? music.stageClearSting : music.gameOverSting;
    }

    private battleTrack(music: TanksMusicConfig): AudioClip | undefined {
        return this.nearWin(music.intensityKillsFromWin) && music.battleIntense !== undefined ? music.battleIntense : music.battle;
    }

    private heldBattleTrack(music: TanksMusicConfig): AudioClip | undefined {
        const playing = this._wantedLoop;
        return playing !== undefined && (playing === music.battle || playing === music.battleIntense) ? playing : this.battleTrack(music);
    }

    private nearWin(killsFromWin: number): boolean {
        this._playerKills = this._botKills = NO_KILLS;
        this._tanks.stream(TANK_ROWS).consume(({tank}) => {
            if (tank.playerNumber === NO_PLAYER) this._botKills = Math.max(this._botKills, tank.kills);
            else this._playerKills = Math.max(this._playerKills, tank.kills);
        });
        if (!isVersus(this.world)) this._playerKills = this.world.resources.get(TanksState).stageKills;
        return this._playerKills >= playerKillsToWinOf(this.world) - killsFromWin || this._botKills >= botTeamKillsToWinOf(this.world) - killsFromWin;
    }

    private roundWinner(): number {
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        return this._winner;
    }

    private ownPlayer(): number {
        const localOwner = localGhostOwnerOf(this.world);
        this._ownPlayer = NO_PLAYER;
        this._ownedTanks.stream(OWN_ROWS).consume(({tank, owner}) => {
            if (owner.connectionId === localOwner && tank.playerNumber !== NO_PLAYER) this._ownPlayer = tank.playerNumber;
        });
        return this._ownPlayer;
    }

    private playStingOnChange(music: TanksMusicConfig): void {
        const sting = this._wantedSting;
        if (sting === this._playedSting) return;
        this._playedSting = sting;
        this._stingVoice = NO_AUDIO_VOICE;
        if (sting === undefined) return;
        this._stingSentGain = music.stingVolume;
        this._stingVoice = AudioSource.playClip(this.world, sting, {bus: MUSIC_BUS, volume: this._stingSentGain});
    }

    private sendStingGain(gain: number): void {
        if (this._stingVoice === NO_AUDIO_VOICE || gain === this._stingSentGain) return;
        AudioSource.setClipVolume(this.world, this._stingVoice, gain);
        this._stingSentGain = gain;
    }

    private follow(wanted: AudioClip | undefined, fadeOutMs: number, fadeInMs: number): void {
        let playing = false;
        for (const layer of this._layers) {
            const isWanted = layer.clip === wanted;
            layer.targetGain = isWanted ? FULL_VOLUME : SILENT;
            layer.fadeMs = isWanted ? fadeInMs : fadeOutMs;
            if (isWanted) playing = true;
        }
        if (!playing && wanted !== undefined) this._layers.push(new MusicLayer(wanted, AudioSource.playClip(this.world, wanted, LOOP_PLAY_OPTIONS), fadeInMs));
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
