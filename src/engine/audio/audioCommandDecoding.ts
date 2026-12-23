import type {HostCommandReader} from "../hostCommands/hostCommandReader";
import {hostedChannelOf} from "../hostCommands/hostCommandScopeNames";
import {
    AUDIO_CHANNEL_NAME,
    AUDIO_OPCODES,
    LOAD_CLIP_FIELDS,
    LOOPING,
    PLAY_FIELDS,
    SET_BUS_GAIN_FIELDS,
    SET_VOICE_GAIN_FIELDS,
    SET_VOICE_RATE_FIELDS,
    STOP_FIELDS,
    UNLOAD_CLIP_FIELDS,
    UPDATE_FIELDS,
} from "./audioCommands";

export type AudioCommand =
    | {readonly kind: "loadClip"; readonly clip: number; readonly bytes: ArrayBuffer}
    | {readonly kind: "unloadClip"; readonly clip: number}
    | {readonly kind: "play"; readonly voice: number; readonly clip: number; readonly bus: number; readonly gain: number; readonly pan: number; readonly rate: number; readonly loop: boolean}
    | {readonly kind: "update"; readonly voice: number; readonly bus: number; readonly gain: number; readonly pan: number; readonly rate: number; readonly loop: boolean}
    | {readonly kind: "stop"; readonly voice: number}
    | {readonly kind: "setBusGain"; readonly bus: number; readonly gain: number}
    | {readonly kind: "suspend"}
    | {readonly kind: "resume"}
    | {readonly kind: "stopAll"}
    | {readonly kind: "setVoiceGain"; readonly voice: number; readonly gain: number}
    | {readonly kind: "setVoiceRate"; readonly voice: number; readonly rate: number};

export function readAudioCommand(reader: HostCommandReader): AudioCommand {
    if (hostedChannelOf(reader.channel) !== AUDIO_CHANNEL_NAME) throw new Error(`readAudioCommand: the record is on the "${reader.channel}" channel, not "${AUDIO_CHANNEL_NAME}"`);
    switch (reader.opcode) {
        case AUDIO_OPCODES.loadClip:
            return {kind: "loadClip", clip: reader.field(LOAD_CLIP_FIELDS.clip), bytes: reader.payload(LOAD_CLIP_FIELDS.payload)};
        case AUDIO_OPCODES.unloadClip:
            return {kind: "unloadClip", clip: reader.field(UNLOAD_CLIP_FIELDS.clip)};
        case AUDIO_OPCODES.play:
            return {
                kind: "play",
                voice: reader.field(PLAY_FIELDS.voice),
                clip: reader.field(PLAY_FIELDS.clip),
                bus: reader.field(PLAY_FIELDS.bus),
                gain: reader.field(PLAY_FIELDS.gain),
                pan: reader.field(PLAY_FIELDS.pan),
                rate: reader.field(PLAY_FIELDS.rate),
                loop: reader.field(PLAY_FIELDS.loop) === LOOPING,
            };
        case AUDIO_OPCODES.update:
            return {
                kind: "update",
                voice: reader.field(UPDATE_FIELDS.voice),
                bus: reader.field(UPDATE_FIELDS.bus),
                gain: reader.field(UPDATE_FIELDS.gain),
                pan: reader.field(UPDATE_FIELDS.pan),
                rate: reader.field(UPDATE_FIELDS.rate),
                loop: reader.field(UPDATE_FIELDS.loop) === LOOPING,
            };
        case AUDIO_OPCODES.stop:
            return {kind: "stop", voice: reader.field(STOP_FIELDS.voice)};
        case AUDIO_OPCODES.setBusGain:
            return {kind: "setBusGain", bus: reader.field(SET_BUS_GAIN_FIELDS.bus), gain: reader.field(SET_BUS_GAIN_FIELDS.gain)};
        case AUDIO_OPCODES.suspend:
            return {kind: "suspend"};
        case AUDIO_OPCODES.resume:
            return {kind: "resume"};
        case AUDIO_OPCODES.stopAll:
            return {kind: "stopAll"};
        case AUDIO_OPCODES.setVoiceGain:
            return {kind: "setVoiceGain", voice: reader.field(SET_VOICE_GAIN_FIELDS.voice), gain: reader.field(SET_VOICE_GAIN_FIELDS.gain)};
        case AUDIO_OPCODES.setVoiceRate:
            return {kind: "setVoiceRate", voice: reader.field(SET_VOICE_RATE_FIELDS.voice), rate: reader.field(SET_VOICE_RATE_FIELDS.rate)};
        default:
            throw new Error(`readAudioCommand: ${reader.opcode} is not an audio opcode`);
    }
}
