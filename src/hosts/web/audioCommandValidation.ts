import {AUDIO_OPCODES, LOOPING, NOT_LOOPING} from "../../engine/audio/audioCommands";
import {LAST_BUS_INDEX, MASTER_BUS_INDEX} from "../../engine/audio/audioDefaults";

const FIRST_ID = 1;
const MIN_PAN = -1;
const MAX_PAN = 1;
const MIN_GAIN = 0;
const MIN_RATE_EXCLUSIVE = 0;
const LOAD_CLIP_FIELD_COUNT = 2;
const UNLOAD_CLIP_FIELD_COUNT = 1;
const PLAY_FIELD_COUNT = 7;
const UPDATE_FIELD_COUNT = 6;
const STOP_FIELD_COUNT = 1;
const SET_BUS_GAIN_FIELD_COUNT = 2;
const SET_VOICE_GAIN_FIELD_COUNT = 2;
const SET_VOICE_RATE_FIELD_COUNT = 2;
const NO_FIELDS = 0;
export const UNKNOWN_FIELD_COUNT = -1;

export function isId(value: number): boolean {
    return Number.isInteger(value) && value >= FIRST_ID;
}

export function isBus(value: number): boolean {
    return Number.isInteger(value) && value >= MASTER_BUS_INDEX && value <= LAST_BUS_INDEX;
}

export function isGain(value: number): boolean {
    return Number.isFinite(value) && value >= MIN_GAIN;
}

export function isPan(value: number): boolean {
    return value >= MIN_PAN && value <= MAX_PAN;
}

export function isRate(value: number): boolean {
    return Number.isFinite(value) && value > MIN_RATE_EXCLUSIVE;
}

export function isLoopFlag(value: number): boolean {
    return value === LOOPING || value === NOT_LOOPING;
}

export function fieldCountOf(opcode: number): number {
    switch (opcode) {
        case AUDIO_OPCODES.loadClip:
            return LOAD_CLIP_FIELD_COUNT;
        case AUDIO_OPCODES.unloadClip:
            return UNLOAD_CLIP_FIELD_COUNT;
        case AUDIO_OPCODES.play:
            return PLAY_FIELD_COUNT;
        case AUDIO_OPCODES.update:
            return UPDATE_FIELD_COUNT;
        case AUDIO_OPCODES.stop:
            return STOP_FIELD_COUNT;
        case AUDIO_OPCODES.setBusGain:
            return SET_BUS_GAIN_FIELD_COUNT;
        case AUDIO_OPCODES.setVoiceGain:
            return SET_VOICE_GAIN_FIELD_COUNT;
        case AUDIO_OPCODES.setVoiceRate:
            return SET_VOICE_RATE_FIELD_COUNT;
        case AUDIO_OPCODES.suspend:
        case AUDIO_OPCODES.resume:
        case AUDIO_OPCODES.stopAll:
            return NO_FIELDS;
        default:
            return UNKNOWN_FIELD_COUNT;
    }
}
