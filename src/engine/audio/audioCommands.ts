import type {HostCommandReader} from "../hostCommands/hostCommandReader";

export const AUDIO_CHANNEL_NAME = "audio";

export const AUDIO_OPCODES = {
    loadClip: 1,
    play: 2,
    update: 3,
    stop: 4,
    setBusGain: 5,
    suspend: 6,
    resume: 7,
    stopAll: 8,
} as const;

export const LOAD_CLIP_FIELDS = {clip: 0, payload: 1} as const;
export const PLAY_FIELDS = {voice: 0, clip: 1, bus: 2, gain: 3, pan: 4, rate: 5, loop: 6} as const;
export const UPDATE_FIELDS = {voice: 0, bus: 1, gain: 2, pan: 3, rate: 4, loop: 5} as const;
export const STOP_FIELDS = {voice: 0} as const;
export const SET_BUS_GAIN_FIELDS = {bus: 0, gain: 1} as const;

export const LOOPING = 1;
export const NOT_LOOPING = 0;

export type AudioCommand =
    | {readonly kind: "loadClip"; readonly clip: number; readonly bytes: ArrayBuffer}
    | {readonly kind: "play"; readonly voice: number; readonly clip: number; readonly bus: number; readonly gain: number; readonly pan: number; readonly rate: number; readonly loop: boolean}
    | {readonly kind: "update"; readonly voice: number; readonly bus: number; readonly gain: number; readonly pan: number; readonly rate: number; readonly loop: boolean}
    | {readonly kind: "stop"; readonly voice: number}
    | {readonly kind: "setBusGain"; readonly bus: number; readonly gain: number}
    | {readonly kind: "suspend"}
    | {readonly kind: "resume"}
    | {readonly kind: "stopAll"};

export function readAudioCommand(reader: HostCommandReader): AudioCommand {
    if (reader.channel !== AUDIO_CHANNEL_NAME) throw new Error(`readAudioCommand: the record is on the "${reader.channel}" channel, not "${AUDIO_CHANNEL_NAME}"`);
    switch (reader.opcode) {
        case AUDIO_OPCODES.loadClip:
            return {kind: "loadClip", clip: reader.field(LOAD_CLIP_FIELDS.clip), bytes: reader.payload(LOAD_CLIP_FIELDS.payload)};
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
        default:
            throw new Error(`readAudioCommand: ${reader.opcode} is not an audio opcode`);
    }
}
