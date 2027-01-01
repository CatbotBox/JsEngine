import {AudioSource, AudioWhenNotLoaded, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioVoice} from "@jsengine/engine/audio";
import {BeforeTranslationSystemGroup, NetworkRoles, PlaySessions, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig} from "../../generated/resources";
import type {EngineSound} from "../../generated/resources";
import {isAlive, NO_PLAYER, Tank} from "../components";
import {EFFECTS_BUS} from "./tankSoundPlayer";
import {simulationRunning} from "../flow/runPhases";

const NO_SESSIONS_ENDED = 0;
const SILENT = 0;
const STILL = 0;
const LOOPING = true;
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner, velocity: Velocity}};

const OwnTank = {
    Absent: 0,
    Idle: 1,
    Moving: 2,
} as const;

type OwnTank = typeof OwnTank[keyof typeof OwnTank];

export class EngineSoundSystem extends System {
    private _tanks = this.createEntityQuery([Tank, GhostOwner, Velocity]);
    private _voice: AudioVoice = NO_AUDIO_VOICE;
    private _voiceVolume = SILENT;
    private _sessionsEnded = NO_SESSIONS_ENDED;
    private _ownTank: OwnTank = OwnTank.Absent;
    private _localOwner = NO_GHOST_OWNER;
    private _running = true;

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
    }

    onUpdate(): void {
        this.forgetVoiceAfterPlayStop();
        const engine = this.world.resources.get(TanksConfig).sounds.engine, ownTank = this.ownTank();
        if (ownTank === OwnTank.Absent || engine.clip === undefined) {
            this.stop();
            return;
        }
        const volume = ownTank === OwnTank.Moving ? engine.volume : SILENT;
        if (this._voice === NO_AUDIO_VOICE) this.start(engine, volume);
        else if (volume !== this._voiceVolume) AudioSource.setClipVolume(this.world, this._voice, volume);
        this._voiceVolume = volume;
    }

    private ownTank(): OwnTank {
        this._localOwner = localGhostOwnerOf(this.world);
        this._ownTank = OwnTank.Absent;
        this._running = simulationRunning(this.world);
        this._tanks.stream(OWN_ROWS).consume(({tank, owner, velocity}) => {
            if (owner.connectionId !== this._localOwner || tank.playerNumber === NO_PLAYER) return;
            const moving = this._running && isAlive(tank) && (velocity.xUnitsPerSecond !== STILL || velocity.yUnitsPerSecond !== STILL);
            this._ownTank = moving ? OwnTank.Moving : OwnTank.Idle;
        });
        return this._ownTank;
    }

    private start(engine: EngineSound, volume: number): void {
        if (engine.clip === undefined) return;
        this._voice = AudioSource.playClip(this.world, engine.clip, {bus: EFFECTS_BUS, volume, loop: LOOPING, whenNotLoaded: AudioWhenNotLoaded.Skip});
    }

    private stop(): void {
        if (this._voice === NO_AUDIO_VOICE) return;
        AudioSource.stopClip(this.world, this._voice);
        this._voice = NO_AUDIO_VOICE;
        this._voiceVolume = SILENT;
    }

    private forgetVoiceAfterPlayStop(): void {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this._sessionsEnded) return;
        this._sessionsEnded = ended;
        this._voice = NO_AUDIO_VOICE;
        this._voiceVolume = SILENT;
    }
}
