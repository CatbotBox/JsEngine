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
    setVoiceGain: 9,
    setVoiceRate: 10,
    unloadClip: 11,
} as const;

export const LOAD_CLIP_FIELDS = {clip: 0, payload: 1} as const;
export const UNLOAD_CLIP_FIELDS = {clip: 0} as const;
export const PLAY_FIELDS = {voice: 0, clip: 1, bus: 2, gain: 3, pan: 4, rate: 5, loop: 6} as const;
export const UPDATE_FIELDS = {voice: 0, bus: 1, gain: 2, pan: 3, rate: 4, loop: 5} as const;
export const STOP_FIELDS = {voice: 0} as const;
export const SET_BUS_GAIN_FIELDS = {bus: 0, gain: 1} as const;
export const SET_VOICE_GAIN_FIELDS = {voice: 0, gain: 1} as const;
export const SET_VOICE_RATE_FIELDS = {voice: 0, rate: 1} as const;

export const AUDIO_REPLY_OPCODES = {
    clipDecoded: 1,
    clipFailed: 2,
    voiceEnded: 3,
} as const;

export const CLIP_DECODED_FIELDS = {clip: 0, durationSeconds: 1} as const;
export const CLIP_FAILED_FIELDS = {clip: 0} as const;
export const VOICE_ENDED_FIELDS = {voice: 0} as const;

export const LOOPING = 1;
export const NOT_LOOPING = 0;
