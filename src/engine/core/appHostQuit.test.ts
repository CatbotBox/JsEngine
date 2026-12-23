import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {App} from "./app";

const CONFIRMED = true;
const DECLINED = false;

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

class Confirmation {
    public asked = 0;
    private answer: ((confirmed: boolean) => void) | undefined;
    private fail: ((error: Error) => void) | undefined;

    public readonly confirm = (): Promise<boolean> => {
        this.asked++;
        return new Promise((resolve, reject) => {
            this.answer = resolve;
            this.fail = reject;
        });
    };

    public async answerWith(confirmed: boolean): Promise<void> {
        this.answer?.(confirmed);
        await settled();
    }

    public async failWith(error: Error): Promise<void> {
        this.fail?.(error);
        await settled();
    }
}

describe("App host quit requests", () => {
    test("without a confirmation a host quit request answers quitting, quits after the frame and is ignored once quitting", () => {
        const platform = new MemoryPlatform();
        const app = new App({platform});
        const world = app.createWorld();
        platform.requestQuitFromHost();
        expect([app.quitPending, platform.quitCount]).toEqual([true, 0]);
        world.step();
        platform.requestQuitFromHost();
        expect([platform.quitRequestAnswers, platform.quitCount]).toEqual([["quitting"], 1]);
    });

    test("with a confirmation the request answers asking and the app plays on until the confirmation says to quit", async () => {
        const platform = new MemoryPlatform();
        const app = new App({platform});
        const world = app.createWorld();
        const confirmation = new Confirmation();
        app.confirmHostQuitRequests(confirmation.confirm);
        platform.requestQuitFromHost();
        world.step();
        expect([confirmation.asked, platform.quitRequestAnswers, app.quitting, platform.quitCount]).toEqual([1, ["asking"], false, 0]);
        await confirmation.answerWith(CONFIRMED);
        platform.requestQuitFromHost();
        world.step();
        expect([confirmation.asked, platform.quitRequestAnswers, platform.quitCount]).toEqual([1, ["asking", "quitting"], 1]);
    });

    test("a declined or failed confirmation answers declined, keeps the app running, and the next request asks again", async () => {
        const platform = new MemoryPlatform();
        const app = new App({platform});
        const world = app.createWorld();
        const confirmation = new Confirmation();
        app.confirmHostQuitRequests(confirmation.confirm);
        platform.requestQuitFromHost();
        await confirmation.answerWith(DECLINED);
        world.step();
        platform.requestQuitFromHost();
        await confirmation.failWith(new Error("the prompt failed"));
        world.step();
        expect([confirmation.asked, platform.quitRequestAnswers, app.quitting, platform.quitCount]).toEqual([2, ["asking", "declined", "asking", "declined"], false, 0]);
    });

    test("a world's own quit request does not ask", () => {
        const platform = new MemoryPlatform();
        const app = new App({platform});
        const confirmation = new Confirmation();
        app.confirmHostQuitRequests(confirmation.confirm);
        const world = app.createWorld();
        world.requestQuit();
        world.step();
        expect([confirmation.asked, platform.quitRequestAnswers, platform.quitCount]).toEqual([0, [], 1]);
    });

    test("once the confirmation is removed host requests quit as before", () => {
        const platform = new MemoryPlatform();
        const app = new App({platform});
        const confirmation = new Confirmation();
        app.confirmHostQuitRequests(confirmation.confirm)();
        const world = app.createWorld();
        platform.requestQuitFromHost();
        world.step();
        expect([confirmation.asked, platform.quitRequestAnswers, platform.quitCount]).toEqual([0, ["quitting"], 1]);
    });
});
