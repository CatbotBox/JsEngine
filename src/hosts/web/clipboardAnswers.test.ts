import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {UiClipboardHost} from "../../engine/ui/node/uiHost";
import {connectedPage} from "./testing/fakeWorldWorker";
import type {ConnectedPage, FakeCellDisplay} from "./testing/fakeWorldWorker";
import type {PageUiHost} from "./worldWorkerPage";
import {FakeScope, openConnection} from "./worldWorkerTestFixtures";

const FIRST = "first";
const SECOND = "second";
const THIRD = "third";

class HeldPageClipboard implements PageUiHost {
    public readonly answers = new Map<string, (written: boolean) => void>();

    public writeClipboardText(text: string): Promise<boolean> {
        return new Promise(resolve => this.answers.set(text, resolve));
    }

    public answer(text: string, written: boolean): void {
        this.answers.get(text)?.(written);
    }

    public setCopyText(): void {}

    public setTextInput(): void {}

    public setPointerShape(): void {}
}

class WorldInPage {
    public readonly heard: [text: string, written: boolean][] = [];
    private deliveredToPage: number;
    private deliveredToWorld: number;

    private constructor(private readonly scope: FakeScope, private readonly clipboard: UiClipboardHost, public readonly page: ConnectedPage<FakeCellDisplay>) {
        this.deliveredToPage = scope.posted.length;
        this.deliveredToWorld = page.worker.posted.length;
    }

    public static async open(uiHost?: PageUiHost): Promise<WorldInPage> {
        const scope = new FakeScope(), connection = await openConnection(scope);
        return new WorldInPage(scope, connection.uiHost().clipboard!, connectedPage({uiHost}));
    }

    public copy(text: string): void {
        void this.clipboard.writeText!(text).then(written => this.heard.push([text, written]));
    }

    public async deliver(): Promise<void> {
        for (const message of this.scope.posted.slice(this.deliveredToPage)) this.page.worker.emit(message);
        this.deliveredToPage = this.scope.posted.length;
        await nextTask();
        for (const message of this.page.worker.posted.slice(this.deliveredToWorld)) this.scope.send(message);
        this.deliveredToWorld = this.page.worker.posted.length;
        await nextTask();
    }
}

describe("a world in a worker hears whether the page wrote to the clipboard", () => {
    test("each of several copies gets its own answer, whichever the browser answers first", async () => {
        const clipboard = new HeldPageClipboard(), world = await WorldInPage.open(clipboard);
        for (const text of [FIRST, SECOND, THIRD]) world.copy(text);
        await world.deliver();
        expect([[...clipboard.answers.keys()], world.heard]).toEqual([[FIRST, SECOND, THIRD], []]);
        clipboard.answer(SECOND, false);
        await world.deliver();
        expect(world.heard).toEqual([[SECOND, false]]);
        clipboard.answer(THIRD, true);
        clipboard.answer(FIRST, true);
        await world.deliver();
        expect(world.heard).toEqual([[SECOND, false], [THIRD, true], [FIRST, true]]);
    });

    test("a page without a UI host answers that nothing was written", async () => {
        const world = await WorldInPage.open();
        world.copy(FIRST);
        await world.deliver();
        expect(world.heard).toEqual([[FIRST, false]]);
    });

    test("a page that stopped its world posts no answer", async () => {
        const clipboard = new HeldPageClipboard(), world = await WorldInPage.open(clipboard);
        world.copy(FIRST);
        await world.deliver();
        world.page.page.stop();
        clipboard.answer(FIRST, true);
        await world.deliver();
        expect([world.heard, world.page.worker.postedOf("clipboardWritten")]).toEqual([[], []]);
    });
});
