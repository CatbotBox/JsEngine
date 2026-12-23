import {describe, expect, test} from "../../src/engine/testing/harness";
import {FilterMode} from "./filters";
import {LoopCanvas} from "./loopCanvas";
import {largestStep, loopJoinStep} from "./loopJoin";
import {loudestMoment} from "./loudness";
import {FOLK_LUTE} from "./instruments/folk";
import {hzOf, midiOf} from "./musicNotation";
import {RENDER_RATE_HZ} from "./renderRate";
import {renderSound, SoundShape} from "./sound";
import {SoundCanvas} from "./soundCanvas";
import {SeededNoise} from "./synthNoise";
import {toneLevel} from "./toneLevel";

const MONO_PLAYBACK_DECIBELS = -3.01;

function thump(): SoundCanvas {
    return new SoundCanvas(1, 7)
        .tone({from: 300, to: 60, bend: 0.04, gain: 1, decay: 0.08})
        .noise({from: 6000, to: 500, bend: 0.05, gain: 0.8, decay: 0.05});
}

describe("renderSound", () => {
    test("reaches its loudness as played, stays under full scale and drops its silent tail", () => {
        const sound = renderSound({file: "thump", shape: SoundShape.Mono, loudness: -20, draw: thump});
        expect(loudestMoment(sound) + MONO_PLAYBACK_DECIBELS).toBeCloseTo(-20, 1);
        expect(sound.peak()).toBeLessThan(0.85);
        expect(sound.length).toBeLessThan(0.8 * RENDER_RATE_HZ);
        expect(Math.abs(sound.left[sound.length - 1])).toBeLessThan(0.0001);
    });

    test("draws the same sound every time", () => {
        expect(thump().finished().left).toEqual(thump().finished().left);
    });
});

describe("a looping sound", () => {
    test("keeps its length and joins its end to its start", () => {
        const loop = renderSound({
            file: "hum", shape: SoundShape.MonoLoop, loudness: -20,
            draw: () => new LoopCanvas(0.5, 9).tone({hz: 97, gain: 1}).noise({mode: FilterMode.LowPass, hz: 600, gain: 1}).knocks({perSecond: 8, hz: 300, gain: 0.5, decay: 0.02, unevenness: 0.2}).throb(6, 0.3),
        });
        expect(loop.length).toBe(RENDER_RATE_HZ / 2);
        expect(loopJoinStep(loop)).toBeLessThan(largestStep(loop));
    });
});

describe("plucked voice", () => {
    test("plays in tune", () => {
        const hz = hzOf(midiOf("A4")), note = FOLK_LUTE({hz, holdSeconds: 1, velocity: 1}, new SeededNoise(3)).left.subarray(0, RENDER_RATE_HZ / 2);
        const inTune = toneLevel(note, hz);
        expect(inTune).toBeGreaterThan(toneLevel(note, hz * 1.006));
        expect(inTune).toBeGreaterThan(toneLevel(note, hz / 1.006));
    });
});
