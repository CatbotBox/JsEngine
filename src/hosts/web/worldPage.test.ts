import {describe, expect, test} from "../../engine/testing/harness";
import {WINDOW_CLOSE_REQUEST_EVENT} from "../../engine/hostWindow/desktopWindowRoutes";
import type {WindowCloseAnswer} from "../../engine/hostWindow/desktopWindowRoutes";
import type {LeaveConfirmation, QuitRequestAnswer} from "../../engine/platform/platform";
import {LEAVE_PROMPT_TEXT, PageLeaving} from "./worldPage";
import type {LeavingEvent, LeavingWindow} from "./worldPage";

const ANSWER_WAIT_MS = 5;
const PAST_ANSWER_WAIT_MS = 20;
const BEFORE_UNLOAD = "beforeunload";
const RUNNING = true;
const STOPPED = false;

function waited(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

class FakeEvent implements LeavingEvent {
    public prevented = false;
    public returnValue: unknown = undefined;

    public constructor(public readonly detail?: unknown) {
    }

    public preventDefault(): void {
        this.prevented = true;
    }
}

class FakeWindow implements LeavingWindow {
    public closes = 0;
    private readonly listeners = new Map<string, Set<(event: LeavingEvent) => void>>();

    public addEventListener(type: string, listener: (event: LeavingEvent) => void): void {
        const listeners = this.listeners.get(type) ?? new Set();
        listeners.add(listener);
        this.listeners.set(type, listeners);
    }

    public removeEventListener(type: string, listener: (event: LeavingEvent) => void): void {
        this.listeners.get(type)?.delete(listener);
    }

    public close(): void {
        this.closes++;
    }

    public listenerCount(type: string): number {
        return this.listeners.get(type)?.size ?? 0;
    }

    public dispatch(type: string, event: FakeEvent): FakeEvent {
        for (const listener of [...this.listeners.get(type) ?? []]) listener(event);
        return event;
    }

    public requestClose(answers: WindowCloseAnswer[]): FakeEvent {
        return this.dispatch(WINDOW_CLOSE_REQUEST_EVENT, new FakeEvent((answer: WindowCloseAnswer) => answers.push(answer)));
    }
}

class FakePage {
    public quitRequests = 0;
    public running = RUNNING;
    private readonly answers = new Set<(answer: QuitRequestAnswer) => void>();
    private readonly confirmations = new Set<(confirmation: LeaveConfirmation) => void>();
    private readonly closes = new Set<() => void>();

    public requestQuit(): boolean {
        this.quitRequests++;
        return this.running;
    }

    public onQuitAnswer(listener: (answer: QuitRequestAnswer) => void): () => void {
        this.answers.add(listener);
        return () => this.answers.delete(listener);
    }

    public onLeaveConfirmation(listener: (confirmation: LeaveConfirmation) => void): () => void {
        this.confirmations.add(listener);
        return () => this.confirmations.delete(listener);
    }

    public onClose(listener: () => void): () => void {
        this.closes.add(listener);
        return () => this.closes.delete(listener);
    }

    public answer(answer: QuitRequestAnswer): void {
        for (const listener of [...this.answers]) listener(answer);
    }

    public confirmLeaving(confirmation: LeaveConfirmation): void {
        for (const listener of [...this.confirmations]) listener(confirmation);
    }

    public close(): void {
        for (const listener of [...this.closes]) listener();
    }
}

function followed(): {window: FakeWindow, page: FakePage, leaving: PageLeaving} {
    const window = new FakeWindow(), page = new FakePage(), leaving = new PageLeaving(window, ANSWER_WAIT_MS);
    leaving.follow(page);
    return {window, page, leaving};
}

describe("PageLeaving (the world page answering window close requests and guarding unsaved changes)", () => {
    test("a close request while the world runs is taken: the page asks the world to quit, and its quitting answer goes to the host", () => {
        const {window, page} = followed();
        const answers: WindowCloseAnswer[] = [];
        const event = window.requestClose(answers);
        page.answer("quitting");
        expect([event.prevented, page.quitRequests, answers]).toEqual([true, 1, ["quitting"]]);
    });

    test("a close request after the world stopped is left to the host to close", () => {
        const {window, page} = followed();
        page.running = STOPPED;
        const answers: WindowCloseAnswer[] = [];
        expect([window.requestClose(answers).prevented, answers]).toEqual([false, []]);
    });

    test("a world that does not answer in time is taken to be quitting", async () => {
        const {window} = followed();
        const answers: WindowCloseAnswer[] = [];
        window.requestClose(answers);
        await waited(PAST_ANSWER_WAIT_MS);
        expect(answers).toEqual(["quitting"]);
    });

    test("while the world asks the host waits with no deadline, and a declined quit is passed on", async () => {
        const {window, page} = followed();
        const answers: WindowCloseAnswer[] = [];
        window.requestClose(answers);
        page.answer("asking");
        await waited(PAST_ANSWER_WAIT_MS);
        const whileAsking = [...answers];
        page.answer("declined");
        page.answer("declined");
        expect([whileAsking, answers]).toEqual([[], ["declined"]]);
    });

    test("a world that quits while it asks tells the host to close instead of closing the window itself", () => {
        const {window, page, leaving} = followed();
        const answers: WindowCloseAnswer[] = [];
        window.requestClose(answers);
        page.answer("asking");
        leaving.quit();
        expect([answers, window.closes]).toEqual([["close"], 0]);
    });

    test("a world that quits with no close request pending closes the window, as before", () => {
        const {window, leaving} = followed();
        leaving.quit();
        expect(window.closes).toBe(1);
    });

    test("while the world confirms leaving, beforeunload is guarded; allowing, the page closing or the world quitting lift the guard", () => {
        const {window, page, leaving} = followed();
        page.confirmLeaving("confirm");
        page.confirmLeaving("confirm");
        const guardedEvent = window.dispatch(BEFORE_UNLOAD, new FakeEvent());
        const counts = [window.listenerCount(BEFORE_UNLOAD), leaving.guarded];
        page.confirmLeaving("allow");
        const allowedEvent = window.dispatch(BEFORE_UNLOAD, new FakeEvent());
        page.confirmLeaving("confirm");
        page.close();
        const afterClose = window.listenerCount(BEFORE_UNLOAD);
        page.confirmLeaving("confirm");
        leaving.quit();
        expect([counts, guardedEvent.prevented, guardedEvent.returnValue, allowedEvent.prevented, afterClose, window.listenerCount(BEFORE_UNLOAD), leaving.guarded])
            .toEqual([[1, true], true, LEAVE_PROMPT_TEXT, false, 0, 0, false]);
    });
});
