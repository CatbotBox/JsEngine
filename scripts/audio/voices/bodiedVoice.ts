import {FilterMode, StateVariableFilter} from "../filters";
import type {BodyResonance} from "./pluckedVoice";
import type {Voice} from "./voice";

export function bodiedVoice(voice: Voice, dryGain: number, body: readonly BodyResonance[]): Voice {
    return (note, noise) => {
        const played = voice(note, noise);
        for (const channel of [played.left, played.right]) {
            const peaks = body.map(peak => ({gain: peak.gain, filter: new StateVariableFilter(FilterMode.BandPass, peak.hz, peak.resonance)}));
            for (let i = 0; i < channel.length; i++) {
                const input = channel[i];
                let sample = dryGain * input;
                for (const peak of peaks) sample += peak.gain * peak.filter.filter(input);
                channel[i] = sample;
            }
        }
        return played;
    };
}
