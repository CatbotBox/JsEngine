import {AudioSource, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioClip, AudioVoice} from "@jsengine/engine/audio";
import {MusicPlayer} from "@jsengine/engine/audio/music";
import {BeforeTranslationSystemGroup, NetworkRoles, PlaySessions, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/resources";
import type {TanksMusicConfig} from "../../generated/resources";
import {NO_PLAYER, Tank, TankRound} from "../components";
import {botTeamKillsToWinOf, playerKillsToWinOf} from "../campaign";
import {isVersus, playsCampaign} from "../session";
import {activeScenePathOf, TITLE_SCENE_FILE} from "../flow/runPhases";

const SILENT = 0;
const FULL_VOLUME = 1;
const NOT_PAUSED = 0;
const FULLY_PAUSED = 1;
const INSTANT_FADE_STEP = 1;
const NO_FADE_MS = 0;
const NO_SESSIONS_ENDED = 0;
const NO_KILLS = 0;
const TANK_ROWS = {read: {tank: Tank}};
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

function approached(current: number, target: number, maxStep: number): number {
    return current < target ? Math.min(target, current + maxStep) : Math.max(target, current - maxStep);
}

function fadeStepOf(deltaMs: number, fadeMs: number): number {
    return fadeMs > NO_FADE_MS ? deltaMs / fadeMs : INSTANT_FADE_STEP;
}

function pausedVolumeOf(music: TanksMusicConfig, pauseAmount: number): number {
    return FULL_VOLUME + (music.pausedVolume - FULL_VOLUME) * pauseAmount;
}

export class TanksMusicSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _ownedTanks = this.createEntityQuery([Tank, GhostOwner]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _player!: MusicPlayer;
    private _wantedSting: AudioClip | undefined;
    private _playedSting: AudioClip | undefined;
    private _stingVoice: AudioVoice = NO_AUDIO_VOICE;
    private _stingSentGain = SILENT;
    private _pauseAmount = NOT_PAUSED;
    private _ducksForPause = false;
    private _ducksForSting = false;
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
        this._player = this.world.resources.getOrCreate(MusicPlayer);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), music = this.world.resources.get(TanksConfig).music, player = this._player;
        player.fadeInMs = player.fadeOutMs = music.crossfadeMs;
        if (playsCampaign(this.world)) this.followRun(state, music);
        else this.followOnlineMatch(music);
        this.duck(music, state.paused);
        if (this.forgetStingAfterPlayStop() || this.world.resources.tryGet(HostCommands)?.player === undefined) return;
        this.playStingOnChange(music);
        this._pauseAmount = approached(this._pauseAmount, state.paused ? FULLY_PAUSED : NOT_PAUSED, fadeStepOf(this.world.time.deltaTimeMs, music.pauseDuckMs));
        this.sendStingGain(pausedVolumeOf(music, this._pauseAmount) * music.stingVolume);
    }

    private forgetStingAfterPlayStop(): boolean {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this._sessionsEnded) return false;
        this._sessionsEnded = ended;
        this._playedSting = undefined;
        this._stingVoice = NO_AUDIO_VOICE;
        this._pauseAmount = NOT_PAUSED;
        return true;
    }

    private duck(music: TanksMusicConfig, paused: boolean): void {
        const ducksForSting = this._wantedSting !== undefined, player = this._player;
        if (paused !== this._ducksForPause) player.duckFadeMs = music.pauseDuckMs;
        else if (ducksForSting !== this._ducksForSting) player.duckFadeMs = music.stingDuckMs;
        this._ducksForPause = paused;
        this._ducksForSting = ducksForSting;
        player.duckVolume = (paused ? music.pausedVolume : FULL_VOLUME) * (ducksForSting ? music.stingDuckVolume : FULL_VOLUME);
    }

    private followRun(state: TanksState, music: TanksMusicConfig): void {
        this._wantedSting = undefined;
        switch (state.phase) {
            case TanksPhase.Title:
                this._player.track = music.title;
                return;
            case TanksPhase.StageClear:
                this._player.track = this.heldBattleTrack(music);
                this._wantedSting = music.stageClearSting;
                return;
            case TanksPhase.Victory:
                this.endRun(music, music.stageClearSting);
                return;
            case TanksPhase.GameOver:
                this.endRun(music, music.gameOverSting);
                return;
            default:
                this._player.track = this.battleTrack(music);
        }
    }

    private endRun(music: TanksMusicConfig, sting: AudioClip | undefined): void {
        this._player.track = undefined;
        this._player.fadeOutMs = music.gameOverFadeMs;
        this._wantedSting = sting;
    }

    private followOnlineMatch(music: TanksMusicConfig): void {
        this._wantedSting = undefined;
        const scene = activeScenePathOf(this.world);
        if (scene === undefined || scene === TITLE_SCENE_FILE) {
            this._player.track = music.title;
            return;
        }
        const winner = this.roundWinner();
        if (winner === NO_PLAYER) {
            this._player.track = this.battleTrack(music);
            return;
        }
        this._player.track = this.heldBattleTrack(music);
        const ownPlayer = this.ownPlayer();
        this._wantedSting = ownPlayer === NO_PLAYER || ownPlayer === winner ? music.stageClearSting : music.gameOverSting;
    }

    private battleTrack(music: TanksMusicConfig): AudioClip | undefined {
        return this.nearWin(music.intensityKillsFromWin) && music.battleIntense !== undefined ? music.battleIntense : music.battle;
    }

    private heldBattleTrack(music: TanksMusicConfig): AudioClip | undefined {
        const playing = this._player.track;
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
        this._stingVoice = AudioSource.playClip(this.world, sting, {bus: this._player.bus, volume: this._stingSentGain});
    }

    private sendStingGain(gain: number): void {
        if (this._stingVoice === NO_AUDIO_VOICE || gain === this._stingSentGain) return;
        AudioSource.setClipVolume(this.world, this._stingVoice, gain);
        this._stingSentGain = gain;
    }
}
