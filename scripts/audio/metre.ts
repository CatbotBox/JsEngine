export interface Metre {
    readonly stepsPerBar: number;
    readonly stepsPerBeat: number;
    readonly accents: readonly number[];
}

const COMMON_BAR_STEPS = 16;
const COMMON_BEAT_STEPS = 4;
const HALF_BAR_STEPS = 8;
const EIGHTH_STEPS = 2;
const BEAT_ACCENT = {bar: 1, half: 0.95, beat: 0.9, eighth: 0.84, sixteenth: 0.77};
const GROUP_ACCENT = {bar: 1, group: 0.92, between: 0.76};

function commonAccentOf(step: number): number {
    if (step === 0) return BEAT_ACCENT.bar;
    if (step % HALF_BAR_STEPS === 0) return BEAT_ACCENT.half;
    if (step % COMMON_BEAT_STEPS === 0) return BEAT_ACCENT.beat;
    return step % EIGHTH_STEPS === 0 ? BEAT_ACCENT.eighth : BEAT_ACCENT.sixteenth;
}

export const COMMON_TIME: Metre = {
    stepsPerBar: COMMON_BAR_STEPS,
    stepsPerBeat: COMMON_BEAT_STEPS,
    accents: Array.from({length: COMMON_BAR_STEPS}, (_, step) => commonAccentOf(step)),
};

export function groupedMetre(stepsPerBeat: number, groupSteps: readonly number[]): Metre {
    const accents = groupSteps.flatMap((steps, group) => Array.from({length: steps}, (_, step) => {
        if (step > 0) return GROUP_ACCENT.between;
        return group === 0 ? GROUP_ACCENT.bar : GROUP_ACCENT.group;
    }));
    return {stepsPerBar: accents.length, stepsPerBeat, accents};
}
