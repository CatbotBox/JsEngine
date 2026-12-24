import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {ASK_AGAIN_MS, HANG_LIMITS, LONG_REQUEST_HANG_LIMITS, PULSE_INTERVAL_MS, WorldHangWatch} from "./worldHangWatch";
import {answerPulses, pulseIdOf, pulseMessage} from "./worldPulseMessages";

const SLOWED_INTERVAL_MS = 60_000;
const SLEPT_MS = 3_600_000;
const FAR_LONGER_MS = 600_000;
const ANSWERING = true;
const SILENT = false;

describe("the watch for a game that no longer answers", () => {
    let nowMs: number;
    let shown: boolean;
    let editing: boolean;
    let requestsTakeLong: boolean;
    let asked: number[];
    let restartedAfterMs: number[];
    let watch: WorldHangWatch;

    beforeEach(() => {
        nowMs = 0;
        shown = editing = true;
        requestsTakeLong = false;
        asked = [];
        restartedAfterMs = [];
        watch = new WorldHangWatch({
            now: () => nowMs,
            isShown: () => shown,
            isEditing: () => editing,
            requestsTakeLong: () => requestsTakeLong,
            ask: pulse => asked.push(pulse),
            restart: silentMs => restartedAfterMs.push(silentMs),
        });
    });

    function pass(durationMs: number, answering: boolean, intervalMs: number = PULSE_INTERVAL_MS): void {
        for (const endMs = nowMs + durationMs; nowMs < endMs;) {
            nowMs += intervalMs;
            watch.tick();
            if (answering) watch.answered(asked[asked.length - 1]);
        }
    }

    function hang(silentMs: number): void {
        pass(PULSE_INTERVAL_MS + silentMs, SILENT);
    }

    test("a game that answers is never taken for one that hangs", () => {
        pass(FAR_LONGER_MS, ANSWERING);
        expect([watch.hangs, watch.silentMs, restartedAfterMs]).toEqual([false, 0, []]);
    });

    test("one that stops answering is noticed after 3 s and started again after 10 s, and it is known when it last answered", () => {
        pass(FAR_LONGER_MS, ANSWERING);
        const answeredMs = nowMs;
        hang(HANG_LIMITS.noticeMs - PULSE_INTERVAL_MS);
        expect(watch.hangs).toBe(false);
        pass(PULSE_INTERVAL_MS, SILENT);
        expect([watch.hangs, watch.silentMs, restartedAfterMs]).toEqual([true, HANG_LIMITS.noticeMs, []]);
        pass(HANG_LIMITS.restartMs - HANG_LIMITS.noticeMs, SILENT);
        expect([restartedAfterMs, watch.lastAnsweredMs]).toEqual([[HANG_LIMITS.restartMs], answeredMs]);
    });

    test("one that answers again is no longer noticed, and the next silence counts from its start", () => {
        hang(HANG_LIMITS.restartMs - PULSE_INTERVAL_MS);
        watch.answered(asked[0]);
        expect([watch.hangs, watch.silentMs]).toEqual([false, 0]);
        hang(HANG_LIMITS.restartMs - PULSE_INTERVAL_MS);
        expect([watch.hangs, restartedAfterMs]).toEqual([true, []]);
    });

    test("an answer to an earlier question is no answer to the latest one", () => {
        pass(PULSE_INTERVAL_MS, ANSWERING);
        hang(HANG_LIMITS.noticeMs);
        watch.answered(asked[0]);
        expect(watch.hangs).toBe(true);
    });

    test("a hidden tab, with its timers slowed or not, is never taken for a hang, and counting starts when it is shown", () => {
        shown = false;
        pass(FAR_LONGER_MS, SILENT);
        pass(FAR_LONGER_MS, SILENT, SLOWED_INTERVAL_MS);
        expect([watch.hangs, restartedAfterMs]).toEqual([false, []]);
        shown = true;
        pass(HANG_LIMITS.noticeMs - PULSE_INTERVAL_MS, SILENT);
        expect(watch.hangs).toBe(false);
        pass(PULSE_INTERVAL_MS, SILENT);
        expect(watch.hangs).toBe(true);
    });

    test("timers slowed without word of the tab being hidden are no hang either", () => {
        pass(FAR_LONGER_MS, SILENT, SLOWED_INTERVAL_MS);
        expect([watch.hangs, restartedAfterMs]).toEqual([false, []]);
    });

    test("the time a computer slept does not count, nor the silence before it", () => {
        hang(HANG_LIMITS.restartMs - PULSE_INTERVAL_MS);
        nowMs += SLEPT_MS;
        watch.tick();
        expect([watch.hangs, watch.silentMs, restartedAfterMs]).toEqual([false, 0, []]);
        pass(HANG_LIMITS.restartMs, SILENT);
        expect(restartedAfterMs).toEqual([HANG_LIMITS.restartMs]);
    });

    test("a long request that was running when the silence began gets more time; one sent later does not", () => {
        requestsTakeLong = true;
        hang(LONG_REQUEST_HANG_LIMITS.noticeMs - PULSE_INTERVAL_MS);
        expect(watch.hangs).toBe(false);
        requestsTakeLong = false;
        pass(PULSE_INTERVAL_MS, SILENT);
        expect([watch.hangs, restartedAfterMs]).toEqual([true, []]);
        pass(LONG_REQUEST_HANG_LIMITS.restartMs - LONG_REQUEST_HANG_LIMITS.noticeMs, SILENT);
        expect(restartedAfterMs).toEqual([LONG_REQUEST_HANG_LIMITS.restartMs]);
        watch.answered(asked[0]);
        hang(PULSE_INTERVAL_MS);
        requestsTakeLong = true;
        pass(HANG_LIMITS.restartMs - PULSE_INTERVAL_MS, SILENT);
        expect(restartedAfterMs).toEqual([LONG_REQUEST_HANG_LIMITS.restartMs, HANG_LIMITS.restartMs]);
    });

    test("during play it is noticed but never started again by itself", () => {
        editing = false;
        hang(FAR_LONGER_MS);
        expect([watch.hangs, restartedAfterMs]).toEqual([true, []]);
    });

    test("whoever keeps waiting is asked again a minute later, and nothing starts again by itself, a sleep in between or not", () => {
        hang(HANG_LIMITS.noticeMs);
        watch.keepWaiting();
        expect(watch.noticeIsDue).toBe(false);
        pass(ASK_AGAIN_MS - PULSE_INTERVAL_MS, SILENT);
        expect(watch.noticeIsDue).toBe(false);
        pass(PULSE_INTERVAL_MS, SILENT);
        expect([watch.noticeIsDue, restartedAfterMs]).toEqual([true, []]);
        watch.keepWaiting();
        nowMs += SLEPT_MS;
        watch.tick();
        pass(ASK_AGAIN_MS - PULSE_INTERVAL_MS, SILENT);
        expect(watch.noticeIsDue).toBe(false);
        watch.answered(asked[0]);
        hang(HANG_LIMITS.restartMs);
        expect(restartedAfterMs).toEqual([HANG_LIMITS.restartMs]);
    });

    test("the game's worker answers each question with its number and nothing else", () => {
        const answers: unknown[] = [];
        let receive: (event: {readonly data: unknown}) => void = () => undefined;
        answerPulses({postMessage: message => answers.push(message), addEventListener: (_type, listener) => receive = listener});
        for (const data of [pulseMessage(4), {type: "init"}, null, "text", pulseMessage(5)]) receive({data});
        expect(answers.map(pulseIdOf)).toEqual([4, 5]);
    });
});
