import {expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {PREDICTION_HISTORY_CAPACITY_TICKS} from "./ghostPrediction";
import {LagCompensatedPosition} from "./lagCompensatedPosition";
import {LagCompensationHistory} from "./lagCompensationHistory";

const TICKS_PER_SNAPSHOT = 3;
const NO_TELEPORTS = 0;
const [TARGET, LATE_TARGET, OTHER] = [7, 8, 9].map(index => makeEntityHandle(index, 1));

function historyOf(lastTick: number, recordedAt: (tick: number) => readonly (typeof TARGET)[]): LagCompensationHistory {
    const history = new LagCompensationHistory();
    for (let tick = 1; tick <= lastTick; tick++) {
        history.beginTick(tick);
        for (const entity of recordedAt(tick)) history.record(entity, tick, 0, 0, NO_TELEPORTS);
        history.finishTick();
    }
    return history;
}

function recordedXAt(history: LagCompensationHistory, viewTick: number, entity = TARGET): number | undefined {
    const out = new LagCompensatedPosition();
    return history.positionAt(entity, viewTick, TICKS_PER_SNAPSHOT, out) ? out.x : undefined;
}

test("past the newest snapshot tick the history holds the newest record, and before an entity's first record it was not seen", () => {
    const history = historyOf(12, tick => tick < 5 ? [TARGET] : [TARGET, LATE_TARGET]);
    expect([recordedXAt(history, 12.5), recordedXAt(history, 5.5, LATE_TARGET), recordedXAt(history, 6, LATE_TARGET), recordedXAt(history, 6, OTHER)]).toEqual([12, undefined, 6, undefined]);
});

test("an entity not recorded in a tick is dropped, and records older than the history capacity are gone", () => {
    const history = historyOf(13, tick => tick < 13 ? [TARGET] : [OTHER]);
    expect([history.entityCount, recordedXAt(history, 6)]).toEqual([1, undefined]);
    const longHistory = historyOf(6 + PREDICTION_HISTORY_CAPACITY_TICKS, () => [TARGET]);
    expect([recordedXAt(longHistory, 6), recordedXAt(longHistory, 9)]).toEqual([undefined, 9]);
});
