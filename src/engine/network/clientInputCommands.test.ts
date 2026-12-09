import {describe, expect, test} from "../testing/harness";
import {
    CATCH_UP_TICKS_ADVANCED,
    CLIENT_INPUT_MARGIN_SMOOTHING,
    ClientInputCommands,
    HOLD_TICKS_ADVANCED,
    INPUT_HISTORY_CAPACITY_TICKS,
    NO_PREDICTED_TICK,
    NORMAL_TICKS_ADVANCED,
    predictedTickLeadTicks,
    SEND_PIPELINE_TICKS,
    TARGET_INPUT_MARGIN_TICKS,
} from "./clientInputCommands";
import {NO_VIEW_TICK} from "./inputCommandCodec";
import {NO_REPORTED_INPUT_MARGIN_TICKS, NO_REPORTED_INPUT_TICK} from "./networkMessages";

const TICK_MS = 1000 / 60;
const ROUND_TRIP_MS = 150;
const ROUND_TRIP_TICKS = 9;
const NEWEST_SERVER_TICK = 100;
const CONNECTION_ID = 3;
const EARLY_MARGIN_TICKS = 6;
const LATE_MARGIN_TICKS = -2;
const IN_BAND_MARGIN_TICKS = 2.9;
const LATE_INPUT_COUNT = 4;
const NO_LATE_INPUTS = 0;
const BODY = [7, 8, 9];
const OTHER_BODY = [1];
const FAR_NEWER_SERVER_TICK = 200;
const ONE_HOLD_TICKS = -1;

function started(): ClientInputCommands {
    const commands = new ClientInputCommands();
    commands.reset(CONNECTION_ID);
    commands.advance(NEWEST_SERVER_TICK, ROUND_TRIP_MS, TICK_MS);
    return commands;
}

function sendAndAdvance(commands: ClientInputCommands, body: readonly number[] = BODY): number {
    const tick = commands.predictedTick;
    if (commands.isSendDue) commands.recordSent(tick, new Uint8Array(body), NO_VIEW_TICK);
    commands.advance(NEWEST_SERVER_TICK, ROUND_TRIP_MS, TICK_MS);
    return tick;
}

describe("ClientInputCommands", () => {
    test("the first predicted tick leads the newest snapshot by the round trip, the send pipeline and the target margin", () => {
        expect(predictedTickLeadTicks(ROUND_TRIP_MS, TICK_MS)).toBe(ROUND_TRIP_TICKS + SEND_PIPELINE_TICKS + TARGET_INPUT_MARGIN_TICKS);
        expect(predictedTickLeadTicks(Number.NaN, TICK_MS)).toBe(SEND_PIPELINE_TICKS + TARGET_INPUT_MARGIN_TICKS);
        const commands = new ClientInputCommands();
        expect([commands.hasPredictedTick, commands.isSendDue]).toEqual([false, false]);
        commands.reset(CONNECTION_ID);
        commands.advance(NEWEST_SERVER_TICK, ROUND_TRIP_MS, TICK_MS);
        expect([commands.predictedTick, commands.predictedTicksAdvanced, commands.isSendDue])
            .toEqual([NEWEST_SERVER_TICK + predictedTickLeadTicks(ROUND_TRIP_MS, TICK_MS), HOLD_TICKS_ADVANCED, true]);
        commands.advance(NEWEST_SERVER_TICK, ROUND_TRIP_MS, TICK_MS);
        expect(commands.predictedTicksAdvanced).toBe(NORMAL_TICKS_ADVANCED);
    });

    test("inputs arriving too early hold the predicted tick for one tick, and a hold tick sends nothing", () => {
        const commands = started();
        const sentTick = sendAndAdvance(commands);
        commands.receiveReport(sentTick, EARLY_MARGIN_TICKS, NO_LATE_INPUTS);
        expect(commands.inputMarginTicks).toBe(EARLY_MARGIN_TICKS);
        const beforeHold = commands.predictedTick;
        sendAndAdvance(commands);
        expect([commands.predictedTick, commands.predictedTicksAdvanced, commands.isSendDue]).toEqual([beforeHold, HOLD_TICKS_ADVANCED, false]);
        expect([commands.inputMarginTicks, commands.leadAdjustmentTicks]).toEqual([EARLY_MARGIN_TICKS - 1, ONE_HOLD_TICKS]);
        commands.receiveReport(sentTick, EARLY_MARGIN_TICKS, NO_LATE_INPUTS);
        expect(commands.inputMarginTicks).toBe(EARLY_MARGIN_TICKS - 1);
    });

    test("late inputs advance the predicted tick by two, and a margin inside the deadband leaves it at one per tick", () => {
        const commands = started();
        const sentTick = sendAndAdvance(commands);
        commands.receiveReport(sentTick, LATE_MARGIN_TICKS, LATE_INPUT_COUNT);
        const before = commands.predictedTick;
        sendAndAdvance(commands);
        expect([commands.predictedTick - before, commands.predictedTicksAdvanced, commands.lateInputCount]).toEqual([CATCH_UP_TICKS_ADVANCED, CATCH_UP_TICKS_ADVANCED, LATE_INPUT_COUNT]);
        const inBand = started();
        const inBandTick = sendAndAdvance(inBand);
        inBand.receiveReport(inBandTick, IN_BAND_MARGIN_TICKS, NO_LATE_INPUTS);
        sendAndAdvance(inBand);
        expect(inBand.predictedTicksAdvanced).toBe(NORMAL_TICKS_ADVANCED);
    });

    test("reports are smoothed, ignored without a sample or for a tick the history no longer holds", () => {
        const commands = started();
        const first = sendAndAdvance(commands);
        commands.receiveReport(NO_REPORTED_INPUT_TICK, NO_REPORTED_INPUT_MARGIN_TICKS, NO_LATE_INPUTS);
        commands.receiveReport(first + INPUT_HISTORY_CAPACITY_TICKS, LATE_MARGIN_TICKS, NO_LATE_INPUTS);
        expect(Number.isNaN(commands.inputMarginTicks)).toBe(true);
        commands.receiveReport(first, TARGET_INPUT_MARGIN_TICKS, NO_LATE_INPUTS);
        commands.receiveReport(first, IN_BAND_MARGIN_TICKS, NO_LATE_INPUTS);
        expect(commands.inputMarginTicks).toBe(TARGET_INPUT_MARGIN_TICKS + CLIENT_INPUT_MARGIN_SMOOTHING * (IN_BAND_MARGIN_TICKS - TARGET_INPUT_MARGIN_TICKS));
    });

    test("a predicted tick that falls behind the newest snapshot restarts ahead of it", () => {
        const commands = started();
        const before = commands.predictedTick;
        commands.receiveReport(sendAndAdvance(commands), EARLY_MARGIN_TICKS, NO_LATE_INPUTS);
        commands.advance(FAR_NEWER_SERVER_TICK, ROUND_TRIP_MS, TICK_MS);
        const restarted = FAR_NEWER_SERVER_TICK + predictedTickLeadTicks(ROUND_TRIP_MS, TICK_MS);
        expect([commands.predictedTick, commands.predictedTicksAdvanced]).toEqual([restarted, restarted - before - NORMAL_TICKS_ADVANCED]);
        expect(Number.isNaN(commands.inputMarginTicks)).toBe(true);
    });

    test("the history returns what was sent for a tick, finds the command a skipped tick repeats, and clears on reset", () => {
        const commands = started();
        const first = sendAndAdvance(commands, BODY);
        const second = sendAndAdvance(commands, OTHER_BODY);
        expect(Array.from(commands.sentInputCommandAt(first)!)).toEqual(BODY);
        expect(Array.from(commands.sentInputCommandAt(second)!)).toEqual(OTHER_BODY);
        expect(commands.sentInputCommandAt(second + 1)).toBeUndefined();
        expect(commands.sentInputTickAtOrBefore(second + 2)).toBe(second);
        expect(commands.lastSentInputTick).toBe(second);
        commands.reset(CONNECTION_ID);
        expect([commands.sentInputCommandAt(first), commands.sentInputTickAtOrBefore(second), commands.predictedTick]).toEqual([undefined, NO_PREDICTED_TICK, NO_PREDICTED_TICK]);
    });
});
