import type {FrameCallback} from "../../engine/platform";
import {intervalPacing} from "../../engine/platform";
import {describe, expect, test} from "../../engine/testing/harness";
import {OVERLOADED_PERIODS, ServerLoad} from "./serverLoad";

const PERIOD_MS = 2000;

describe("ServerLoad", () => {
    test("measures the time of the ticks and says so when a world stays too slow", () => {
        let nowMs = 0, ticks = 0, frame: FrameCallback = () => undefined;
        const load = new ServerLoad({now: () => nowMs, tickCount: () => ticks, wantedTicksPerSecond: () => 60});
        const run = (count: number, tookMs: number): void => {
            for (let tick = 0; tick < count; tick++) frame(nowMs);
            nowMs += PERIOD_MS - count * tookMs;
        };
        let tickTakesMs = 5;
        load.measured({start: (_, onFrame) => {
            frame = onFrame;
            return () => undefined;
        }}).start(intervalPacing(1), () => {
            ticks++;
            nowMs += tickTakesMs;
        });
        run(120, tickTakesMs);
        expect(load.takePeriod()).toEqual({ticksPerSecond: 60, tickMs: 5, longestFrameMs: 5, busyShare: 0.3, isOverloaded: false});
        tickTakesMs = 40;
        for (let period = 1; period <= OVERLOADED_PERIODS; period++) {
            run(50, tickTakesMs);
            const report = load.takePeriod();
            expect([report.ticksPerSecond, report.isOverloaded, load.isWarningDue(report)]).toEqual([25, period === OVERLOADED_PERIODS, period === OVERLOADED_PERIODS]);
        }
        run(50, tickTakesMs);
        expect(load.isWarningDue(load.takePeriod())).toBe(false);
    });
});
