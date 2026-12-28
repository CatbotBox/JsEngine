import {describe, expect, test} from "../../engine/testing/harness";
import {SLOW_START_TEXT, SLOW_START_WAIT_MS} from "./slowStartNotice";
import {connectedPage, PAGE_NAME, STATUS_HIDDEN} from "./testing/fakeWorldWorker";
import {withFakeTimers} from "./testing/fakeTimers";
import {STOPPED_STATUS, startingStatus} from "./worldWorkerPage";
import {frameWithText} from "./worldWorkerTestFixtures";

const STARTING = startingStatus(PAGE_NAME);
const LOADING = "Loading assets: 34/35 files, 1.1/1.2 MB";
const ALMOST_MS = SLOW_START_WAIT_MS - 1;

describe("a start that takes long", () => {
    test("says that the connection is slow after eight seconds without news, once", () => withFakeTimers(timers => {
        const {display} = connectedPage();
        timers.advance(ALMOST_MS);
        expect(display.shown).toEqual([STARTING]);
        timers.advance(1);
        timers.advance(SLOW_START_WAIT_MS);
        expect(display.shown).toEqual([STARTING, `Starting ${PAGE_NAME}... This is taking long. The connection may be slow.`]);
    }));

    test("a new status replaces the notice and starts the wait again", () => withFakeTimers(timers => {
        const {display, worker} = connectedPage();
        timers.advance(SLOW_START_WAIT_MS);
        worker.emit({type: "status", text: LOADING});
        timers.advance(ALMOST_MS);
        expect(display.shown.at(-1)).toBe(LOADING);
        timers.advance(1);
        expect(display.shown.at(-1)).toBe(`${LOADING} ${SLOW_START_TEXT}`);
    }));

    test("the notice never comes once the game shows a frame, is ready, failed or ended", () => {
        const ends: [message: object, shownLast: string][] = [
            [{type: "frame", frame: frameWithText(2, 1)}, STARTING],
            [{type: "ready"}, STATUS_HIDDEN],
            [{type: "error", message: "no list"}, `error: Could not start ${PAGE_NAME}: no list`],
            [{type: "quit"}, STOPPED_STATUS],
        ];
        for (const [message, shownLast] of ends) {
            withFakeTimers(timers => {
                const {display, worker} = connectedPage();
                worker.emit(message);
                worker.emit({type: "status", text: "late"});
                const shown = display.shown.length;
                timers.advance(SLOW_START_WAIT_MS);
                expect([display.shown.length, display.shown.includes(shownLast)]).toEqual([shown, true]);
            });
        }
    });

    test("nor after an uncaught error or once the page stopped the worker", () => withFakeTimers(timers => {
        const failed = connectedPage(), stopped = connectedPage();
        failed.worker.dispatch("error", {message: "kaboom"});
        stopped.page.stop();
        timers.advance(SLOW_START_WAIT_MS);
        expect([failed.display.shown, stopped.display.shown]).toEqual([[STARTING, `error: Error in ${PAGE_NAME}: kaboom`], [STARTING]]);
    }));
});
