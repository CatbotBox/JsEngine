import {Resource} from "../core/resource";
import type {ResourceManager} from "../core/resourceManager";
import {HostCommands} from "../hostCommands/hostCommands";
import {MAT4_ELEMENT} from "../math/mat4Layout";
import type {AudioClip} from "./audioClip";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, LOOPING, NOT_LOOPING} from "./audioCommands";
import {MASTER_BUS_INDEX, MASTER_BUS_NAME} from "./audioDefaults";
import {AudioMixer} from "./audioMixer";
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

export function effectiveBusGain(volume: number, muted: boolean): number {
    return muted ? MUTED_GAIN : volume;
}

export class AudioPlayback extends Resource {
    public voiceGain = MUTED_GAIN;
    public voicePan = CENTRE_PAN;
    private commands: HostCommands | undefined = undefined;
    private channel = NO_CHANNEL;
    private readonly defaultMixer = new AudioMixer();
    private mixer: AudioMixer = this.defaultMixer;
    private readonly clipIds = new Map<AudioClip, number>();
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

    public newVoiceId(): number {
        return this.nextVoiceId++;
    }

    public clipIdOf(clip: AudioClip): number {
        const known = this.clipIds.get(clip);
        if (known !== undefined) return known;
        const id = this.nextClipId++;
        this.clipIds.set(clip, id);
        const commands = this.begin(AUDIO_OPCODES.loadClip);
        commands.pushField(id);
        commands.pushPayload(clip.bytes.slice().buffer);
        return id;
    }

    public recordPlay(voice: number, clipId: number, bus: number, gain: number, pan: number, rate: number, loop: boolean): void {
        const commands = this.begin(AUDIO_OPCODES.play);
        commands.pushField(voice);
        commands.pushField(clipId);
        this.pushVoiceState(commands, bus, gain, pan, rate, loop);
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
