import {NetworkRoles} from "../../core/networkRoles";
import {NO_ENDED_PLAY_SESSIONS, PlaySessions} from "../../core/playSessions";
import {System} from "../../core/system";
import type {SystemCtor} from "../../core/system";
import {HostCommands} from "../../hostCommands/hostCommands";
import {AfterPhysicsSystemGroup} from "../../physics/afterPhysicsSystemGroup";
import type {AudioClip} from "../audioClip";
import {FULL_VOLUME} from "../audioDefaults";
import type {AudioVoice} from "../audioDefaults";
import {AudioSource} from "../audioSource";
import {AudioSystem} from "../audioSystem";
import {MusicPlayer} from "./musicPlayer";

const SILENT = 0;
const NO_DUCK_SWING = 0;
const INSTANT_FADE_STEP = 1;
const NO_FADE_MS = 0;

class MusicLayer {
    public gain = SILENT;
    public targetGain = FULL_VOLUME;
    public sentGain = SILENT;
    public duckWhileFadingOutOrUndefined: number | undefined = undefined;

    public constructor(public readonly clip: AudioClip, public readonly voice: AudioVoice, public fadeMs: number, public volume: number) {
    }
}

function approached(current: number, target: number, maxStep: number): number {
    return current < target ? Math.min(target, current + maxStep) : Math.max(target, current - maxStep);
}

function fadeStepOf(deltaMs: number, fadeMs: number): number {
    return fadeMs > NO_FADE_MS ? deltaMs / fadeMs : INSTANT_FADE_STEP;
}

export class MusicPlayerSystem extends System {
    private readonly _layers: MusicLayer[] = [];
    private _duckVolume = FULL_VOLUME;
    private _duckTarget = FULL_VOLUME;
    private _duckSwing = NO_DUCK_SWING;
    private _sessionsEnded = NO_ENDED_PLAY_SESSIONS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [AudioSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(MusicPlayer);
        this._sessionsEnded = this.endedSessions();
    }

    onUpdate(): void {
        if (this.forgetVoicesAfterPlayStop() || this.world.resources.tryGet(HostCommands)?.player === undefined) return;
        const player = this.world.resources.get(MusicPlayer), deltaMs = this.world.time.deltaTimeMs;
        this.follow(player);
        this.followDuck(player, deltaMs);
        this.fadeLayers(deltaMs);
    }

    private endedSessions(): number {
        return this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_ENDED_PLAY_SESSIONS;
    }

    private forgetVoicesAfterPlayStop(): boolean {
        const ended = this.endedSessions();
        if (ended === this._sessionsEnded) return false;
        this._sessionsEnded = ended;
        this._layers.length = 0;
        this._duckVolume = FULL_VOLUME;
        this._duckTarget = FULL_VOLUME;
        this._duckSwing = NO_DUCK_SWING;
        return true;
    }

    private follow(player: MusicPlayer): void {
        const wanted = player.track;
        let playing = false;
        for (const layer of this._layers) {
            const isWanted = layer.clip === wanted;
            if (isWanted) layer.duckWhileFadingOutOrUndefined = undefined;
            else if (layer.duckWhileFadingOutOrUndefined === undefined) layer.duckWhileFadingOutOrUndefined = this._duckVolume;
            layer.targetGain = isWanted ? FULL_VOLUME : SILENT;
            layer.fadeMs = isWanted ? player.fadeInMs : player.fadeOutMs;
            if (!isWanted) continue;
            layer.volume = player.volume;
            playing = true;
        }
        if (playing || wanted === undefined) return;
        const voice = AudioSource.playClip(this.world, wanted, {bus: player.bus, volume: SILENT, loop: true});
        this._layers.push(new MusicLayer(wanted, voice, player.fadeInMs, player.volume));
    }

    private followDuck(player: MusicPlayer, deltaMs: number): void {
        const target = player.duckVolume;
        if (target !== this._duckTarget) {
            this._duckSwing = Math.max(Math.abs(target - this._duckTarget), Math.abs(target - this._duckVolume));
            this._duckTarget = target;
        }
        this._duckVolume = approached(this._duckVolume, target, this._duckSwing * fadeStepOf(deltaMs, player.duckFadeMs));
    }

    private fadeLayers(deltaMs: number): void {
        const layers = this._layers;
        for (let i = layers.length - 1; i >= 0; i--) {
            const layer = layers[i];
            layer.gain = approached(layer.gain, layer.targetGain, fadeStepOf(deltaMs, layer.fadeMs));
            if (layer.gain === SILENT && layer.targetGain === SILENT) {
                AudioSource.stopClip(this.world, layer.voice);
                layers[i] = layers[layers.length - 1];
                layers.pop();
                continue;
            }
            const gain = layer.gain * layer.volume * (layer.duckWhileFadingOutOrUndefined ?? this._duckVolume);
            if (gain === layer.sentGain) continue;
            AudioSource.setClipVolume(this.world, layer.voice, gain);
            layer.sentGain = gain;
        }
    }
}
