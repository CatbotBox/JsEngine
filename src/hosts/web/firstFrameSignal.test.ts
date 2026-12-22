import {describe, expect, test} from "../../engine/testing/harness";
import {showsMoreThanOneColor} from "./canvasContentCheck";
import {FIRST_FRAME_EVENT, FIRST_FRAME_SHOWN, FirstFrameSignal, FRAME_CHECK_INTERVAL_MS} from "./firstFrameSignal";
import type {FirstFrameWindow} from "./firstFrameSignal";

const FRAME_MS = 16;
const BLANK = false;
const VISIBLE = true;
const BLACK = [0, 0, 0, 255];
const NEARLY_BLACK = [3, 3, 3, 255];
const BLUE = [0, 0, 90, 255];
const NOT_DRAWN = [0, 0, 0, 0];

class SignalledWindow implements FirstFrameWindow {
    public readonly document = {documentElement: {dataset: {} as {firstFrame?: string}}};
    public readonly signals: string[] = [];
    private readonly callbacks = new Map<number, (timestampMs: number) => void>();
    private lastHandle = 0;
    private timestampMs = 0;

    public dispatchEvent(event: Event): void {
        this.signals.push(`${event.type}:${this.document.documentElement.dataset.firstFrame}`);
    }

    public requestAnimationFrame(callback: (timestampMs: number) => void): number {
        this.callbacks.set(++this.lastHandle, callback);
        return this.lastHandle;
    }

    public cancelAnimationFrame(handle: number): void {
        this.callbacks.delete(handle);
    }

    public runFor(ms: number): void {
        for (const end = this.timestampMs + ms; this.timestampMs < end; this.timestampMs += FRAME_MS) {
            const due = [...this.callbacks.values()];
            this.callbacks.clear();
            for (const callback of due) callback(this.timestampMs);
        }
    }

    public get waiting(): number {
        return this.callbacks.size;
    }
}

const SENT_ONCE = [`${FIRST_FRAME_EVENT}:${FIRST_FRAME_SHOWN}`];

describe("the first frame signal", () => {
    test("sets the data attribute before it dispatches, once, and stops checking", () => {
        const view = new SignalledWindow(), signal = new FirstFrameSignal(view);
        signal.sendOnceVisible(() => VISIBLE);
        expect(view.signals).toEqual([]);
        view.runFor(FRAME_MS);
        expect([view.signals, view.waiting]).toEqual([SENT_ONCE, 0]);
        signal.sendOnceVisible(() => VISIBLE);
        view.runFor(FRAME_CHECK_INTERVAL_MS * 2);
        expect([view.signals, view.waiting]).toEqual([SENT_ONCE, 0]);
    });

    test("waits for a frame that is not blank, checking at intervals", () => {
        const view = new SignalledWindow();
        let shown = BLANK, checks = 0;
        new FirstFrameSignal(view).sendOnceVisible(() => {
            checks++;
            return shown;
        });
        view.runFor(FRAME_CHECK_INTERVAL_MS * 5);
        expect(view.signals).toEqual([]);
        expect(checks).toBeLessThan(6);
        shown = VISIBLE;
        view.runFor(FRAME_CHECK_INTERVAL_MS * 2);
        expect(view.signals).toEqual(SENT_ONCE);
    });

    test("a stopped attempt sends nothing, and the attempt after it still sends", () => {
        const view = new SignalledWindow(), signal = new FirstFrameSignal(view);
        const stop = signal.sendOnceVisible(() => VISIBLE);
        stop();
        view.runFor(FRAME_CHECK_INTERVAL_MS * 2);
        expect(view.signals).toEqual([]);
        signal.sendOnceVisible(() => VISIBLE);
        view.runFor(FRAME_MS);
        expect(view.signals).toEqual(SENT_ONCE);
    });
});

describe("the canvas content check", () => {
    test("a canvas of one color, or not drawn yet, is blank; one with a visibly different pixel is not", () => {
        expect(showsMoreThanOneColor([...BLACK, ...BLACK, ...BLACK])).toBe(false);
        expect(showsMoreThanOneColor([...BLUE, ...BLUE])).toBe(false);
        expect(showsMoreThanOneColor([...NOT_DRAWN, ...NOT_DRAWN])).toBe(false);
        expect(showsMoreThanOneColor([...BLACK, ...NEARLY_BLACK])).toBe(false);
        expect(showsMoreThanOneColor([...BLACK, ...BLACK, ...BLUE])).toBe(true);
    });
});
