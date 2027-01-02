import {commandBufferOf} from "../core/entityCommandBufferSystem";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {errorText} from "../debugging/errorText";
import {HostCommands} from "../hostCommands/hostCommands";
import type {HostCommandReply} from "../hostCommands/hostCommandReply";
import {MAT4_ELEMENT} from "../math/mat4Layout";
import {AssetFiles} from "../project/assetFiles";
import type {ProjectAssetFiles} from "../project/assetFiles";
import {FREE_RUNNING} from "../tasks/runOptions";
import {startTask} from "../tasks/startTask";
import type {AudioClip, AudioClipFetcher} from "./audioClip";
import {AudioClipFetchTask} from "./audioClipFetchTask";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, AUDIO_REPLY_OPCODES, CLIP_DECODED_FIELDS, CLIP_FAILED_FIELDS, LOOPING, NOT_LOOPING, VOICE_ENDED_FIELDS} from "./audioCommands";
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
const NOT_FETCHING = -1;
const ONE_CLIP = 1;
const CLIP_FETCH_ENTITY_PREFIX = "Audio clip ";
const UNEXPLAINED_CLIP_PROBLEM = "the host could not decode it";

function stopsNothing(): void {
}

type ClipState = typeof CLIP_FETCHING | typeof CLIP_LOADED | typeof CLIP_FAILED;

export function effectiveBusGain(volume: number, muted: boolean): number {
    return muted ? MUTED_GAIN : volume;
}

export function unknownBusError(ownerLabel: string, bus: string): Error {
    return new Error(`${ownerLabel} plays on the bus "${bus}", which AudioMixer does not define; add it to AudioMixer.buses or use the master bus ""`);
}

export function openAudioPlayback(world: World, caller: string): AudioPlayback {
    const playback = world.resources.tryGet(AudioPlayback);
    if (playback === undefined || !playback.isOpen) {
        throw new Error(`${caller} needs AUDIO_SYSTEMS: use an audio component so the generator adds them, or call createSystems(world, AUDIO_SYSTEMS)`);
    }
    playback.refresh(world);
    return playback;
}

class RequestedClip {
    public state: ClipState = CLIP_FETCHING;
    public readonly waitingVoices: AudioVoice[] = [];
    public fetchOrNone: AudioClipFetchTask | undefined = undefined;
    public fetchEntity: Entity = NULL_ENTITY;

    public constructor(public readonly id: number, public readonly clip: AudioClip) {
    }
}

export class AudioPlayback extends Resource {
    public voiceGain = MUTED_GAIN;
    public voicePan = CENTRE_PAN;
    private commands: HostCommands | undefined = undefined;
    private world: World | undefined = undefined;
    private channel = NO_CHANNEL;
    private assetFiles: ProjectAssetFiles | undefined = undefined;
    private readonly defaultMixer = new AudioMixer();
    private mixer: AudioMixer = this.defaultMixer;
    private readonly clips = new Map<AudioClip, RequestedClip>();
    private fetching: RequestedClip[] = [];
    private nextClipId = FIRST_CLIP_ID;
    private nextVoiceId = FIRST_VOICE_ID;
    private readonly busIndices = new Map<string, number>();
    private nextBusIndex = FIRST_NAMED_BUS_INDEX;
    private readonly sentBusGains: number[] = [];
    private readonly soundingVoices = new Set<AudioVoice>();
    private stopReplies: () => void = stopsNothing;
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

    public refresh(world: World): void {
        const resources = world.resources;
        this.world = world;
        const commands = resources.getOrCreate(HostCommands);
        if (commands !== this.commands) {
            this.stopReplies();
            this.commands = commands;
            this.channel = commands.channel(AUDIO_CHANNEL_NAME);
            this.stopReplies = commands.onReply(AUDIO_CHANNEL_NAME, reply => this.receive(reply));
        }
        this.mixer = resources.tryGet(AudioMixer) ?? this.defaultMixer;
        this.assetFiles = resources.tryGet(AssetFiles)?.files;
    }

    public close(): void {
        this.commands = undefined;
        this.channel = NO_CHANNEL;
        this.stopReplies();
        this.stopReplies = stopsNothing;
        this.soundingVoices.clear();
        const fetching = this.fetching;
        this.fetching = [];
        if (this.world === undefined) return;
        const buffer = commandBufferOf(this.world);
        for (const requested of fetching) buffer.destroyEntity(requested.fetchEntity);
    }

    public applyClipFetches(): void {
        if (this.fetching.length === 0) return;
        const fetching = this.fetching;
        this.fetching = [];
        for (const requested of fetching) {
            const fetch = requested.fetchOrNone!;
            if (fetch.state === "done") this.clipFetched(requested, fetch.result!);
            else if (fetch.state === "failed") this.clipFetchFailed(requested, errorText(fetch.error));
            else this.fetching.push(requested);
        }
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
        if (commands.player !== undefined) this.soundingVoices.add(voice);
        return voice;
    }

    public isSounding(voice: AudioVoice): boolean {
        return this.soundingVoices.has(voice);
    }

    public loadClip(clip: AudioClip): void {
        if (!this.clips.has(clip)) this.requestClip(clip);
    }

    public unloadClip(clip: AudioClip): void {
        const requested = this.clips.get(clip);
        if (requested === undefined) return;
        if (requested.state !== CLIP_LOADED) commandBufferOf(this.world!).destroyEntity(requested.fetchEntity);
        if (requested.state === CLIP_FETCHING) return;
        this.clips.delete(clip);
        if (requested.state === CLIP_LOADED) this.begin(AUDIO_OPCODES.unloadClip).pushField(requested.id);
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
        this.soundingVoices.delete(voice);
        this.begin(AUDIO_OPCODES.stop).pushField(voice);
    }

    public recordSuspend(): void {
        this.begin(AUDIO_OPCODES.suspend);
    }

    public recordResume(): void {
        this.begin(AUDIO_OPCODES.resume);
    }

    public recordStopAll(): void {
        this.soundingVoices.clear();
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
        const fetcher = this.fetcherOf(clip);
        const bytes = fetcher === undefined ? clip.readBytes() : clip.bytesIfReadable();
        const requested = new RequestedClip(this.nextClipId++, clip);
        this.clips.set(clip, requested);
        clip.problem = undefined;
        if (bytes !== undefined) this.recordLoadClip(requested, bytes);
        else if (fetcher !== undefined) this.fetchClip(requested, fetcher);
        return requested;
    }

    private fetcherOf(clip: AudioClip): AudioClipFetcher | undefined {
        const files = this.assetFiles;
        if (clip.fetcherOrNone !== undefined || files === undefined) return clip.fetcherOrNone;
        return async () => {
            await files.ensureLoaded([clip.sourcePath]);
            return clip.readBytes();
        };
    }

    private receive(reply: HostCommandReply): void {
        switch (reply.opcode) {
            case AUDIO_REPLY_OPCODES.clipDecoded: {
                const clip = this.clipWithId(reply.fields[CLIP_DECODED_FIELDS.clip]);
                if (clip !== undefined) clip.durationSeconds = reply.fields[CLIP_DECODED_FIELDS.durationSeconds];
                return;
            }
            case AUDIO_REPLY_OPCODES.clipFailed: {
                const clip = this.clipWithId(reply.fields[CLIP_FAILED_FIELDS.clip]);
                if (clip !== undefined) this.clipFailed(clip, reply.textOrNone ?? UNEXPLAINED_CLIP_PROBLEM);
                return;
            }
            case AUDIO_REPLY_OPCODES.voiceEnded:
                this.soundingVoices.delete(reply.fields[VOICE_ENDED_FIELDS.voice]);
                return;
        }
    }

    private clipFailed(clip: AudioClip, problem: string): void {
        clip.problem = problem;
        console.warn(`The audio clip "${clip.sourcePath}" stays silent, because it cannot be decoded here: ${problem}`);
    }

    private clipWithId(id: number): AudioClip | undefined {
        for (const requested of this.clips.values()) if (requested.id === id) return requested.clip;
        return undefined;
    }

    private fetchClip(requested: RequestedClip, fetcher: AudioClipFetcher): void {
        const world = this.world!;
        const buffer = commandBufferOf(world);
        const fetch = new AudioClipFetchTask(fetcher, requested.clip, removed => this.clipFetchRemoved(removed));
        requested.fetchOrNone = fetch;
        requested.fetchEntity = buffer.createEntity(`${CLIP_FETCH_ENTITY_PREFIX}${requested.clip.sourcePath}`);
        startTask(world, buffer, requested.fetchEntity, fetch, FREE_RUNNING);
        this.fetching.push(requested);
    }

    private clipFetched(requested: RequestedClip, bytes: Uint8Array): void {
        this.recordLoadClip(requested, bytes);
        requested.waitingVoices.length = 0;
        requested.fetchOrNone = undefined;
        commandBufferOf(this.world!).destroyEntity(requested.fetchEntity);
    }

    private clipFetchFailed(requested: RequestedClip, problem: string): void {
        requested.clip.problem = problem;
        requested.state = CLIP_FAILED;
        requested.fetchOrNone = undefined;
        this.stopWaitingVoices(requested);
    }

    private clipFetchRemoved(fetch: AudioClipFetchTask): void {
        const index = this.fetching.findIndex(requested => requested.fetchOrNone === fetch);
        if (index === NOT_FETCHING) return;
        const [requested] = this.fetching.splice(index, ONE_CLIP);
        this.clips.delete(requested.clip);
        if (this.isOpen) this.stopWaitingVoices(requested);
    }

    private stopWaitingVoices(requested: RequestedClip): void {
        const waiting = requested.waitingVoices;
        for (let i = 0; i < waiting.length; i++) this.recordStop(waiting[i]);
        waiting.length = 0;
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
