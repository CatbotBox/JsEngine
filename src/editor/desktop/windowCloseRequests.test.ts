import {describe, expect, test} from "../../engine/testing/harness";
import type {WindowCloseAnswer} from "../../engine/hostWindow";
import {askPageBeforeClosing, CLOSE_REQUEST_SCRIPT} from "./windowCloseRequests";
import type {CloseEvent, CloseRequestedWindow} from "./windowCloseRequests";

const GRACE_MS = 5;
const PAST_GRACE_MS = 20;

function waited(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

class FakeCloseEvent implements CloseEvent {
    public prevented = false;

    public preventDefault(): void {
        this.prevented = true;
    }
}

class FakeElectronWindow implements CloseRequestedWindow {
    public readonly scripts: string[] = [];
    public closes = 0;
    public destroyed = false;
    public closed = false;
    private closeListener: ((event: CloseEvent) => void) | undefined;
    private answer: ((answer: unknown) => void) | undefined;
    private fail: ((error: Error) => void) | undefined;

    public readonly webContents = {
        executeJavaScript: (code: string): Promise<unknown> => {
            this.scripts.push(code);
            return new Promise((resolve, reject) => {
                this.answer = resolve;
                this.fail = reject;
            });
        },
    };

    public on(_event: "close", listener: (event: CloseEvent) => void): void {
        this.closeListener = listener;
    }

    public isDestroyed(): boolean {
        return this.destroyed;
    }

    public close(): void {
        this.closes++;
        this.clickClose();
    }

    public destroy(): void {
        this.destroyed = true;
    }

    public clickClose(): FakeCloseEvent {
        const event = new FakeCloseEvent();
        this.closeListener?.(event);
        if (!event.prevented) this.closed = true;
        return event;
    }

    public async pageAnswers(answer: WindowCloseAnswer): Promise<void> {
        this.answer?.(answer);
        await waited(0);
    }

    public async pageFails(): Promise<void> {
        this.fail?.(new Error("the page is gone"));
        await waited(0);
    }
}

function asked(): FakeElectronWindow {
    const window = new FakeElectronWindow();
    askPageBeforeClosing(window, GRACE_MS);
    return window;
}

describe("askPageBeforeClosing (the desktop host asking the page before a window closes)", () => {
    test("a close click is held while the page is asked with the close request script", () => {
        const window = asked();
        expect([window.clickClose().prevented, window.scripts]).toEqual([true, [CLOSE_REQUEST_SCRIPT]]);
    });

    test("a page that is not running answers close and the window closes at once", async () => {
        const window = asked();
        window.clickClose();
        await window.pageAnswers("close");
        expect([window.closes, window.closed, window.destroyed]).toEqual([1, true, false]);
    });

    test("a quitting page gets the grace time, a further click closes, and a page that never finishes is destroyed after it", async () => {
        const window = asked();
        window.clickClose();
        await window.pageAnswers("quitting");
        const beforeGrace = window.destroyed;
        await waited(PAST_GRACE_MS);
        expect([beforeGrace, window.destroyed, window.clickClose().prevented]).toEqual([false, true, false]);
    });

    test("while the page asks, further clicks are held without asking again, and a declined quit lets the next click ask again", async () => {
        const window = asked();
        window.clickClose();
        const heldAgain = window.clickClose().prevented;
        await window.pageAnswers("declined");
        await waited(PAST_GRACE_MS);
        const afterDecline = [window.destroyed, window.closed, window.scripts.length];
        const askedAgain = window.clickClose().prevented;
        expect([heldAgain, afterDecline, askedAgain, window.scripts.length]).toEqual([true, [false, false, 1], true, 2]);
    });

    test("a page that fails to answer is destroyed", async () => {
        const window = asked();
        window.clickClose();
        await window.pageFails();
        expect(window.destroyed).toBe(true);
    });

    test("the close request script answers close when no page listener takes the request", async () => {
        const target = new EventTarget();
        const run = new Function("dispatchEvent", "CustomEvent", `return ${CLOSE_REQUEST_SCRIPT};`) as (dispatch: EventTarget["dispatchEvent"], customEvent: typeof CustomEvent) => Promise<unknown>;
        expect(await run(event => target.dispatchEvent(event), CustomEvent)).toBe("close");
    });
});
