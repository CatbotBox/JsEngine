import {Resource} from "../core/resource";
import type {ResourceManager} from "../core/resourceManager";
import type {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {MAT4_ELEMENT} from "../math/mat4Layout";
import {AssetFiles} from "../project/assetFiles";
import type {ProjectAssetFiles} from "../project/assetFiles";
import type {AudioClip} from "./audioClip";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, LOOPING, NOT_LOOPING} from "./audioCommands";
import {MASTER_BUS_INDEX, MASTER_BUS_NAME, NO_AUDIO_VOICE} from "./audioDefaults";
import type {AudioVoice} from "./audioDefaults";
import {AudioMixer} from "./audioMixer";
import {AudioWhenNotLoaded} from "./audioWhenNotLoaded";
import {linearRolloffGain, listenerDistanceUnits, stereoPan} from "./spatialAudio";

export const UNKNOWN_BUS = -1;

const FIRST_CLIP_ID = 1;
const FIRST_VOICE_ID = 1;
const FIRST_NAMED_BUS_INDEX = 1;
const NO_CHANNEL = -1;
const MUTED_GAIN = 0;
const CENTRE_PAN = 0;
const NEVER_SENT_GAIN = NaN;
const ORIGIN_UNITS = 0;
const CLIP_FETCHING = 0;
const CLIP_LOADED = 1;
const CLIP_FAILED = 2;

type ClipState = typeof CLIP_FETCHING | typeof CLIP_LOADED | typeof CLIP_FAILED;

export function effectiveBusGain(volume: number, muted: boolean): number {
    return muted ? MUTED_GAIN : volume;
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function unknownBusError(ownerLabel: string, bus: string): Error {
    return new Error(`${ownerLabel} plays on the bus "${bus}", which AudioMixer does not define; add it to AudioMixer.buses or use the master bus ""`);
}

export function openAudioPlayback(world: World, caller: string): AudioPlayback {
    const playback = world.resources.tryGet(AudioPlayback);
    if (playback === undefined || !playback.isOpen) {
        throw new Error(`${caller} needs AUDIO_SYSTEMS: use an audio component so the generator adds them, or call createSystems(world, AUDIO_SYSTEMS)`);
    }
    playback.refresh(world.resources);
    return playback;
}

class RequestedClip {
    public state: ClipState = CLIP_FETCHING;
    public readonly waitingVoices: AudioVoice[] = [];

    public constructor(public readonly id: number) {
    }
}

export class AudioPlayback extends Resource {
    public voiceGain = MUTED_GAIN;
    public voicePan = CENTRE_PAN;
    private commands: HostCommands | undefined = undefined;
    private channel = NO_CHANNEL;
    private assetFiles: ProjectAssetFiles | undefined = undefined;
    private readonly defaultMixer = new AudioMixer();
    private mixer: AudioMixer = this.defaultMixer;
    private readonly clips = new Map<AudioClip, RequestedClip>();
    private nextClipId = FIRST_CLIP_ID;
    private nextVoiceId = FIRST_VOICE_ID;
    private readonly busIndices = new Map<string, number>();
    private nextBusIndex = FIRST_NAMED_BUS_INDEX;
    private readonly sentBusGains: number[] = [];
    private hasListener = false;
    private listenerIgnoresZ = false;
    private listenerX = ORIGIN_UNITS;
    private listenerY = ORIGIN_UNITS;
    private listenerZ = ORIGIN_UNITS;
    private rightX = ORIGIN_UNITS;
    private rightY = ORIGIN_UNITS;
    private rightZ = ORIGIN_UNITS;

    public get isOpen(): boolean {
        return this.commands !== undefined;
    }

    public refresh(resources: ResourceManager): void {
        const commands = resources.getOrCreate(HostCommands);
        if (commands !== this.commands) {
            this.commands = commands;
            this.channel = commands.channel(AUDIO_CHANNEL_NAME);
        }
        this.mixer = resources.tryGet(AudioMixer) ?? this.defaultMixer;
        this.assetFiles = resources.tryGet(AssetFiles)?.files;
    }

    public close(): void {
        this.commands = undefined;
        this.channel = NO_CHANNEL;
    }

    public syncBusGains(): void {
        const mixer = this.mixer;
        this.sendBusGain(MASTER_BUS_INDEX, effectiveBusGain(mixer.volume, mixer.muted));
        const buses = mixer.buses;
        for (let i = 0; i < buses.length; i++) {
            const bus = buses[i];
            if (bus.name === MASTER_BUS_NAME) continue;
            this.sendBusGain(this.assignBusIndex(bus.name), effectiveBusGain(bus.volume, bus.muted));
        }
    }

    public busIndexOf(name: string): number {
        if (name === MASTER_BUS_NAME) return MASTER_BUS_INDEX;
        const known = this.busIndices.get(name);
        if (known !== undefined) return known;
        const buses = this.mixer.buses;
        for (let i = 0; i < buses.length; i++) if (buses[i].name === name) return this.assignBusIndex(name);
        return UNKNOWN_BUS;
    }

    public setListener(matrix: Float32Array, ignoreZ: boolean): void {
        this.hasListener = true;
        this.listenerIgnoresZ = ignoreZ;
        this.listenerX = matrix[MAT4_ELEMENT.m03];
        this.listenerY = matrix[MAT4_ELEMENT.m13];
        this.listenerZ = matrix[MAT4_ELEMENT.m23];
        this.rightX = matrix[MAT4_ELEMENT.m00];
        this.rightY = matrix[MAT4_ELEMENT.m10];
        this.rightZ = matrix[MAT4_ELEMENT.m20];
    }

    public clearListener(): void {
        this.hasListener = false;
    }

    public computeFlatVoice(volume: number): void {
        this.voiceGain = volume;
        this.voicePan = CENTRE_PAN;
    }

    public computeSpatialVoice(volume: number, x: number, y: number, z: number, minDistanceUnits: number, maxDistanceUnits: number): void {
        if (!this.hasListener) {
            this.computeFlatVoice(volume);
            return;
        }
        const offsetX = x - this.listenerX, offsetY = y - this.listenerY, offsetZ = z - this.listenerZ, ignoreZ = this.listenerIgnoresZ;
        this.voiceGain = volume * linearRolloffGain(listenerDistanceUnits(offsetX, offsetY, offsetZ, ignoreZ), minDistanceUnits, maxDistanceUnits);
        this.voicePan = stereoPan(offsetX, offsetY, offsetZ, this.rightX, this.rightY, this.rightZ, ignoreZ);
    }

    public playVoice(clip: AudioClip, whenNotLoaded: AudioWhenNotLoaded, bus: number, gain: number, pan: number, rate: number, loop: boolean): AudioVoice {
        const playable = this.playableClip(clip, whenNotLoaded);
        if (playable === undefined) return NO_AUDIO_VOICE;
        const voice = this.nextVoiceId++;
        const commands = this.begin(AUDIO_OPCODES.play);
        commands.pushField(voice);
        commands.pushField(playable.id);
        this.pushVoiceState(commands, bus, gain, pan, rate, loop);
        if (playable.state === CLIP_FETCHING) playable.waitingVoices.push(voice);
        return voice;
    }

    public playFlatVoice(clip: AudioClip, whenNotLoaded: AudioWhenNotLoaded, bus: number, gain: number, rate: number, loop: boolean): AudioVoice {
        return this.playVoice(clip, whenNotLoaded, bus, gain, CENTRE_PAN, rate, loop);
    }

    public recordVoiceGain(voice: AudioVoice, gain: number): void {
        const commands = this.begin(AUDIO_OPCODES.setVoiceGain);
        commands.pushField(voice);
        commands.pushField(gain);
    }

    public recordVoiceRate(voice: AudioVoice, rate: number): void {
        const commands = this.begin(AUDIO_OPCODES.setVoiceRate);
        commands.pushField(voice);
        commands.pushField(rate);
    }

    public recordUpdate(voice: number, bus: number, gain: number, pan: number, rate: number, loop: boolean): void {
        const commands = this.begin(AUDIO_OPCODES.update);
        commands.pushField(voice);
        this.pushVoiceState(commands, bus, gain, pan, rate, loop);
    }

    public recordStop(voice: number): void {
        this.begin(AUDIO_OPCODES.stop).pushField(voice);
    }

    public recordSuspend(): void {
        this.begin(AUDIO_OPCODES.suspend);
    }

    public recordResume(): void {
        this.begin(AUDIO_OPCODES.resume);
    }

    public recordStopAll(): void {
        this.begin(AUDIO_OPCODES.stopAll);
    }

    public playBack(): void {
        this.commands?.playBack();
    }

    private playableClip(clip: AudioClip, whenNotLoaded: AudioWhenNotLoaded): RequestedClip | undefined {
        const requested = this.clips.get(clip) ?? this.requestClip(clip);
        if (requested.state === CLIP_LOADED) return requested;
        return requested.state === CLIP_FAILED || whenNotLoaded === AudioWhenNotLoaded.Skip ? undefined : requested;
    }

    private requestClip(clip: AudioClip): RequestedClip {
        const files = this.assetFiles;
        const bytes = files === undefined ? clip.readBytes() : clip.bytesIfReadable();
        const requested = new RequestedClip(this.nextClipId++);
        this.clips.set(clip, requested);
        if (bytes !== undefined) this.recordLoadClip(requested, bytes);
        else if (files !== undefined) this.fetchClip(clip, requested, files);
        return requested;
    }

    private fetchClip(clip: AudioClip, requested: RequestedClip, files: ProjectAssetFiles): void {
        files.ensureLoaded([clip.sourcePath]).then(
            () => this.clipFetched(clip, requested),
            (error: unknown) => this.clipFetchFailed(clip, requested, error),
        );
    }

    private clipFetched(clip: AudioClip, requested: RequestedClip): void {
        if (!this.isOpen) return;
        let bytes: Uint8Array;
        try {
            bytes = clip.readBytes();
        } catch (error) {
            this.clipFetchFailed(clip, requested, error);
            return;
        }
        this.recordLoadClip(requested, bytes);
        requested.waitingVoices.length = 0;
    }

    private clipFetchFailed(clip: AudioClip, requested: RequestedClip, error: unknown): void {
        if (!this.isOpen) return;
        requested.state = CLIP_FAILED;
        const waiting = requested.waitingVoices;
        for (let i = 0; i < waiting.length; i++) this.recordStop(waiting[i]);
        waiting.length = 0;
        console.warn(`Audio clip "${clip.sourcePath}" could not be fetched, so it stays silent: ${describeError(error)}`);
    }

    private recordLoadClip(requested: RequestedClip, bytes: Uint8Array): void {
        requested.state = CLIP_LOADED;
        const commands = this.begin(AUDIO_OPCODES.loadClip);
        commands.pushField(requested.id);
        commands.pushPayload(bytes.slice().buffer);
    }

    private sendBusGain(bus: number, gain: number): void {
        if (this.sentBusGains[bus] === gain) return;
        while (this.sentBusGains.length <= bus) this.sentBusGains.push(NEVER_SENT_GAIN);
        this.sentBusGains[bus] = gain;
        const commands = this.begin(AUDIO_OPCODES.setBusGain);
        commands.pushField(bus);
        commands.pushField(gain);
    }

    private assignBusIndex(name: string): number {
        const known = this.busIndices.get(name);
        if (known !== undefined) return known;
        const index = this.nextBusIndex++;
        this.busIndices.set(name, index);
        return index;
    }

    private pushVoiceState(commands: HostCommands, bus: number, gain: number, pan: number, rate: number, loop: boolean): void {
        commands.pushField(bus);
        commands.pushField(gain);
        commands.pushField(pan);
        commands.pushField(rate);
        commands.pushField(loop ? LOOPING : NOT_LOOPING);
    }

    private begin(opcode: number): HostCommands {
        const commands = this.commands;
        if (commands === undefined) throw new Error("AudioPlayback records only while AudioSystem is in the world");
        commands.beginRecord(this.channel, opcode);
        return commands;
    }
}
