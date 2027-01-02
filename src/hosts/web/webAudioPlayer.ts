import {
    AUDIO_OPCODES,
    AUDIO_REPLY_OPCODES,
    LOAD_CLIP_FIELDS,
    LOOPING,
    PLAY_FIELDS,
    SET_BUS_GAIN_FIELDS,
    SET_VOICE_GAIN_FIELDS,
    SET_VOICE_RATE_FIELDS,
    STOP_FIELDS,
    UNLOAD_CLIP_FIELDS,
    UPDATE_FIELDS,
} from "../../engine/audio/audioCommands";
import {LAST_BUS_INDEX, MASTER_BUS_INDEX} from "../../engine/audio/audioDefaults";
import {mp3LoopOf} from "../../engine/audio/mp3LoopTags";
import type {AudioLoop} from "../../engine/audio/mp3LoopTags";
import {errorText} from "../../engine/debugging/errorText";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import type {HostCommandReplier} from "./hostCommandRouter";
import {fieldCountOf, isBus, isGain, isId, isLoopFlag, isPan, isRate, UNKNOWN_FIELD_COUNT} from "./audioCommandValidation";
import type {WebAudioBuffer, WebAudioBufferSourceNode, WebAudioContext, WebAudioGainNode, WebAudioPannerNode} from "../../engine/audio/webAudioContext";

export type {WebAudioBuffer, WebAudioBufferSourceNode, WebAudioContext, WebAudioGainNode, WebAudioNode, WebAudioPannerNode, WebAudioParam} from "../../engine/audio/webAudioContext";

export const PARAM_SMOOTHING_SECONDS = 0.01;

const UNKNOWN_OPCODE = "an unknown opcode";
const WRONG_FIELD_COUNT = "the wrong number of fields for its opcode";
const INVALID_VOICE = "a voice id that is not an integer >= 1";
const INVALID_CLIP = "a clip id that is not an integer >= 1";
const INVALID_BUS = `a bus that is not an integer from ${MASTER_BUS_INDEX} to ${LAST_BUS_INDEX}`;
const INVALID_GAIN = "a gain that is not a finite number >= 0";
const INVALID_PAN = "a pan outside [-1, 1]";
const INVALID_RATE = "a rate that is not a finite number > 0";
const INVALID_LOOP = "a loop flag that is neither 0 nor 1";
const INVALID_PAYLOAD = "a payload that is not an ArrayBuffer of the batch";
const NOT_WAITING = -1;
const RUNNING_CONTEXT = "running";

function tellNobody(): void {
}

function repliesToNobody(): void {
}

class ClipState {
    public buffer: WebAudioBuffer | undefined = undefined;
    public loop: AudioLoop | undefined = undefined;
    public loading = false;
    public failed = false;
    public readonly waitingVoices: number[] = [];
}

class VoiceState {
    public source: WebAudioBufferSourceNode | undefined = undefined;
    public gainNode: WebAudioGainNode | undefined = undefined;
    public pannerNode: WebAudioPannerNode | undefined = undefined;

    public constructor(public readonly id: number, public readonly clip: number, public bus: number, public gain: number, public pan: number, public rate: number, public loop: boolean) {
    }
}

export class WebAudioPlayer {
    private readonly master: WebAudioGainNode;
    private readonly buses: (WebAudioGainNode | undefined)[] = [];
    private readonly busGainsSet: boolean[] = [];
    private readonly clips = new Map<number, ClipState>();
    private readonly voices = new Map<number, VoiceState>();
    private readonly warnings = new Set<string>();
    private closed = false;
    private locked = false;
    private suspendedByGame = false;
    private unlocked: () => void = tellNobody;
    private readonly warnResumeFailed = (error: unknown): void => this.warnOnce(`Audio could not resume: ${String(error)}`);
    private readonly warnSuspendFailed = (error: unknown): void => this.warnOnce(`Audio could not suspend: ${String(error)}`);
    private readonly warnCloseFailed = (error: unknown): void => this.warnOnce(`Audio could not close: ${String(error)}`);

    public constructor(private readonly context: WebAudioContext, private readonly reply: HostCommandReplier = repliesToNobody) {
        this.master = context.createGain();
        this.master.connect(context.destination);
    }

    public get voiceCount(): number {
        return this.voices.size;
    }

    public resume(): void {
        this.suspendedByGame = false;
        if (this.locked) this.tryUnlock();
        else if (!this.closed) this.context.resume().catch(this.warnResumeFailed);
    }

    public lockUntilAllowed(unlocked: () => void): void {
        this.locked = true;
        this.unlocked = unlocked;
        this.tryUnlock();
    }

    public tryUnlock(): void {
        if (this.locked && !this.closed) this.context.resume().then(this.finishUnlock, this.finishUnlock);
    }

    public suspend(): void {
        this.suspendedByGame = true;
        if (!this.closed && !this.locked) this.context.suspend().catch(this.warnSuspendFailed);
    }

    public play(reader: HostCommandReader): void {
        if (this.closed) return;
        const opcode = reader.opcode;
        const expectedFields = fieldCountOf(opcode);
        if (expectedFields === UNKNOWN_FIELD_COUNT) return this.ignore(UNKNOWN_OPCODE);
        if (reader.fieldCount !== expectedFields) return this.ignore(WRONG_FIELD_COUNT);
        switch (opcode) {
            case AUDIO_OPCODES.loadClip:
                return this.loadClip(reader);
            case AUDIO_OPCODES.unloadClip:
                return this.unloadClip(reader);
            case AUDIO_OPCODES.play:
                return this.playVoice(reader);
            case AUDIO_OPCODES.update:
                return this.updateVoice(reader);
            case AUDIO_OPCODES.stop:
                return this.stopVoice(reader);
            case AUDIO_OPCODES.setBusGain:
                return this.setBusGain(reader);
            case AUDIO_OPCODES.setVoiceGain:
                return this.setVoiceGain(reader);
            case AUDIO_OPCODES.setVoiceRate:
                return this.setVoiceRate(reader);
            case AUDIO_OPCODES.suspend:
                return this.suspend();
            case AUDIO_OPCODES.resume:
                return this.resume();
            case AUDIO_OPCODES.stopAll:
                return this.stopAll();
        }
    }

    private stopAll(): void {
        for (const voice of this.voices.values()) this.release(voice);
        this.voices.clear();
        for (const clip of this.clips.values()) clip.waitingVoices.length = 0;
    }

    public close(): void {
        if (this.closed) return;
        this.stopAll();
        this.closed = true;
        this.context.close().catch(this.warnCloseFailed);
    }

    private readonly finishUnlock = (): void => {
        if (!this.locked || this.closed || this.context.state !== RUNNING_CONTEXT) return;
        this.locked = false;
        for (const voice of this.voices.values()) this.startHeld(voice);
        if (this.suspendedByGame) this.suspend();
        this.unlocked();
    };

    private startHeld(voice: VoiceState): void {
        const buffer = this.clips.get(voice.clip)?.buffer;
        if (!voice.loop) this.forgetVoice(voice.id);
        else if (buffer !== undefined) this.start(voice, buffer);
    }

    private loadClip(reader: HostCommandReader): void {
        const id = reader.field(LOAD_CLIP_FIELDS.clip);
        if (!isId(id)) return this.ignore(INVALID_CLIP);
        const bytes = this.payloadOf(reader, LOAD_CLIP_FIELDS.payload);
        if (bytes === undefined) return this.ignore(INVALID_PAYLOAD);
        const clip = this.clipState(id);
        if (clip.loading) return;
        clip.loading = true;
        clip.loop = mp3LoopOf(new Uint8Array(bytes));
        this.context.decodeAudioData(bytes).then(
            buffer => this.clipDecoded(id, clip, buffer),
            (error: unknown) => this.clipFailed(id, clip, error),
        );
    }

    private unloadClip(reader: HostCommandReader): void {
        const id = reader.field(UNLOAD_CLIP_FIELDS.clip);
        if (!isId(id)) return this.ignore(INVALID_CLIP);
        const clip = this.clips.get(id);
        if (clip === undefined) return;
        this.clips.delete(id);
        clip.waitingVoices.length = 0;
        for (const voice of this.voices.values()) {
            if (voice.clip !== id) continue;
            this.release(voice);
            this.forgetVoice(voice.id);
        }
    }

    private clipDecoded(id: number, clip: ClipState, buffer: WebAudioBuffer): void {
        const waiting = clip.waitingVoices;
        if (this.closed || this.clips.get(id) !== clip) {
            waiting.length = 0;
            return;
        }
        clip.buffer = buffer;
        this.reply({opcode: AUDIO_REPLY_OPCODES.clipDecoded, fields: [id, buffer.duration]});
        for (let i = 0; i < waiting.length; i++) {
            const voice = this.voices.get(waiting[i]);
            if (voice !== undefined && voice.source === undefined) this.start(voice, buffer);
        }
        waiting.length = 0;
    }

    private clipFailed(id: number, clip: ClipState, error: unknown): void {
        clip.failed = true;
        const waiting = clip.waitingVoices;
        for (let i = 0; i < waiting.length; i++) {
            const voice = this.voices.get(waiting[i]);
            if (voice !== undefined && voice.source === undefined) this.forgetVoice(voice.id);
        }
        waiting.length = 0;
        this.reply({opcode: AUDIO_REPLY_OPCODES.clipFailed, fields: [id], textOrNone: errorText(error)});
    }

    private playVoice(reader: HostCommandReader): void {
        const id = reader.field(PLAY_FIELDS.voice), clipId = reader.field(PLAY_FIELDS.clip);
        const bus = reader.field(PLAY_FIELDS.bus), gain = reader.field(PLAY_FIELDS.gain), pan = reader.field(PLAY_FIELDS.pan);
        const rate = reader.field(PLAY_FIELDS.rate), loop = reader.field(PLAY_FIELDS.loop);
        if (!isId(id)) return this.ignore(INVALID_VOICE);
        if (!isId(clipId)) return this.ignore(INVALID_CLIP);
        const problem = this.voiceStateProblem(bus, gain, pan, rate, loop);
        if (problem !== undefined) return this.ignore(problem);
        const clip = this.clipState(clipId);
        if (clip.failed || (this.locked && loop !== LOOPING)) return this.voiceEnded(id);
        const previous = this.voices.get(id);
        if (previous !== undefined) this.release(previous);
        const voice = new VoiceState(id, clipId, bus, gain, pan, rate, loop === LOOPING);
        this.voices.set(id, voice);
        if (clip.buffer !== undefined) this.start(voice, clip.buffer);
        else clip.waitingVoices.push(id);
    }

    private updateVoice(reader: HostCommandReader): void {
        const id = reader.field(UPDATE_FIELDS.voice);
        const bus = reader.field(UPDATE_FIELDS.bus), gain = reader.field(UPDATE_FIELDS.gain), pan = reader.field(UPDATE_FIELDS.pan);
        const rate = reader.field(UPDATE_FIELDS.rate), loop = reader.field(UPDATE_FIELDS.loop);
        if (!isId(id)) return this.ignore(INVALID_VOICE);
        const problem = this.voiceStateProblem(bus, gain, pan, rate, loop);
        if (problem !== undefined) return this.ignore(problem);
        const voice = this.voices.get(id);
        if (voice === undefined) return;
        const busChanged = voice.bus !== bus;
        voice.bus = bus;
        voice.gain = gain;
        voice.pan = pan;
        voice.rate = rate;
        voice.loop = loop === LOOPING;
        const source = voice.source, gainNode = voice.gainNode, pannerNode = voice.pannerNode;
        if (source === undefined || gainNode === undefined || pannerNode === undefined) return;
        const now = this.context.currentTime;
        gainNode.gain.setTargetAtTime(gain, now, PARAM_SMOOTHING_SECONDS);
        pannerNode.pan.setTargetAtTime(pan, now, PARAM_SMOOTHING_SECONDS);
        source.playbackRate.setTargetAtTime(rate, now, PARAM_SMOOTHING_SECONDS);
        source.loop = voice.loop;
        if (busChanged) {
            pannerNode.disconnect();
            pannerNode.connect(this.busNode(bus));
        }
    }

    private stopVoice(reader: HostCommandReader): void {
        const id = reader.field(STOP_FIELDS.voice);
        if (!isId(id)) return this.ignore(INVALID_VOICE);
        const voice = this.voices.get(id);
        if (voice === undefined) return;
        this.voices.delete(id);
        if (voice.source === undefined) this.stopWaiting(voice);
        else this.release(voice);
    }

    private setVoiceGain(reader: HostCommandReader): void {
        const id = reader.field(SET_VOICE_GAIN_FIELDS.voice), gain = reader.field(SET_VOICE_GAIN_FIELDS.gain);
        if (!isId(id)) return this.ignore(INVALID_VOICE);
        if (!isGain(gain)) return this.ignore(INVALID_GAIN);
        const voice = this.voices.get(id);
        if (voice === undefined) return;
        voice.gain = gain;
        voice.gainNode?.gain.setTargetAtTime(gain, this.context.currentTime, PARAM_SMOOTHING_SECONDS);
    }

    private setVoiceRate(reader: HostCommandReader): void {
        const id = reader.field(SET_VOICE_RATE_FIELDS.voice), rate = reader.field(SET_VOICE_RATE_FIELDS.rate);
        if (!isId(id)) return this.ignore(INVALID_VOICE);
        if (!isRate(rate)) return this.ignore(INVALID_RATE);
        const voice = this.voices.get(id);
        if (voice === undefined) return;
        voice.rate = rate;
        voice.source?.playbackRate.setTargetAtTime(rate, this.context.currentTime, PARAM_SMOOTHING_SECONDS);
    }

    private clipState(id: number): ClipState {
        const known = this.clips.get(id);
        if (known !== undefined) return known;
        const clip = new ClipState();
        this.clips.set(id, clip);
        return clip;
    }

    private stopWaiting(voice: VoiceState): void {
        const waiting = this.clips.get(voice.clip)?.waitingVoices;
        if (waiting === undefined) return;
        const index = waiting.indexOf(voice.id);
        if (index !== NOT_WAITING) waiting.splice(index, 1);
    }

    private setBusGain(reader: HostCommandReader): void {
        const bus = reader.field(SET_BUS_GAIN_FIELDS.bus), gain = reader.field(SET_BUS_GAIN_FIELDS.gain);
        if (!isBus(bus)) return this.ignore(INVALID_BUS);
        if (!isGain(gain)) return this.ignore(INVALID_GAIN);
        const node = this.busNode(bus);
        if (this.busGainsSet[bus] === true) {
            node.gain.setTargetAtTime(gain, this.context.currentTime, PARAM_SMOOTHING_SECONDS);
            return;
        }
        node.gain.value = gain;
        while (this.busGainsSet.length < bus) this.busGainsSet.push(false);
        this.busGainsSet[bus] = true;
    }

    private voiceStateProblem(bus: number, gain: number, pan: number, rate: number, loop: number): string | undefined {
        if (!isBus(bus)) return INVALID_BUS;
        if (!isGain(gain)) return INVALID_GAIN;
        if (!isPan(pan)) return INVALID_PAN;
        if (!isRate(rate)) return INVALID_RATE;
        if (!isLoopFlag(loop)) return INVALID_LOOP;
        return undefined;
    }

    private payloadOf(reader: HostCommandReader, fieldIndex: number): ArrayBuffer | undefined {
        try {
            const payload: unknown = reader.payload(fieldIndex);
            return payload instanceof ArrayBuffer ? payload : undefined;
        } catch {
            return undefined;
        }
    }

    private busNode(bus: number): WebAudioGainNode {
        if (bus === MASTER_BUS_INDEX) return this.master;
        const known = this.buses[bus];
        if (known !== undefined) return known;
        const node = this.context.createGain();
        node.connect(this.master);
        while (this.buses.length < bus) this.buses.push(undefined);
        this.buses[bus] = node;
        return node;
    }

    private start(voice: VoiceState, buffer: WebAudioBuffer): void {
        if (this.locked) return;
        const context = this.context;
        const source = context.createBufferSource(), gainNode = context.createGain(), pannerNode = context.createStereoPanner();
        source.buffer = buffer;
        source.loop = voice.loop;
        const loop = this.clips.get(voice.clip)?.loop;
        if (loop !== undefined) {
            source.loopStart = loop.startSeconds;
            source.loopEnd = loop.endSeconds;
        }
        source.playbackRate.value = voice.rate;
        gainNode.gain.value = voice.gain;
        pannerNode.pan.value = voice.pan;
        source.connect(gainNode);
        gainNode.connect(pannerNode);
        pannerNode.connect(this.busNode(voice.bus));
        source.onended = () => this.ended(voice);
        voice.source = source;
        voice.gainNode = gainNode;
        voice.pannerNode = pannerNode;
        source.start();
    }

    private ended(voice: VoiceState): void {
        if (this.voices.get(voice.id) !== voice) return;
        this.forgetVoice(voice.id);
        this.disconnect(voice);
    }

    private forgetVoice(id: number): void {
        this.voices.delete(id);
        this.voiceEnded(id);
    }

    private voiceEnded(id: number): void {
        this.reply({opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [id]});
    }

    private release(voice: VoiceState): void {
        const source = voice.source;
        if (source === undefined) return;
        source.onended = null;
        source.stop();
        this.disconnect(voice);
    }

    private disconnect(voice: VoiceState): void {
        voice.source?.disconnect();
        voice.gainNode?.disconnect();
        voice.pannerNode?.disconnect();
        voice.source = undefined;
        voice.gainNode = undefined;
        voice.pannerNode = undefined;
    }

    private ignore(problem: string): void {
        this.warnOnce(`Audio ignored a host command record with ${problem}`);
    }

    private warnOnce(message: string): void {
        if (this.warnings.has(message)) return;
        this.warnings.add(message);
        console.warn(message);
    }
}
