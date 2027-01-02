import type {ServerAnswer, ServerQuestion} from "./serverQuestions";

export interface ScreenPlace {
    readonly x: number;
    readonly y: number;
}

export interface ScreenArea extends ScreenPlace {
    readonly width: number;
    readonly height: number;
}

export interface PressedKey {
    readonly key: string;
    readonly code: string;
    readonly keyCode: number;
}

export interface TestBrowser {
    readonly name: string;
    readonly consoleLines: string[];
    readonly errors: string[];
    readonly picturesShowGraphicsDevice: boolean;
    readonly limitStorageOrNone: ((origin: string, bytesOrNullForAll: number | null) => Promise<void>) | undefined;
    open(url: string): Promise<void>;
    evaluate<Result>(expression: string): Promise<Result>;
    hasProjectServer(): Promise<boolean>;
    askProjectServer(question: ServerQuestion, deadlineMs: number): Promise<ServerAnswer>;
    runBeforePages(source: string): Promise<void>;
    picture(area?: ScreenArea): Promise<string>;
    click(x: number, y: number): Promise<void>;
    doubleClick(x: number, y: number): Promise<void>;
    drag(places: readonly ScreenPlace[]): Promise<void>;
    wheel(place: ScreenPlace, pixelsDown: number): Promise<void>;
    press(key: PressedKey, holdMs?: number): Promise<void>;
    withControl(key: PressedKey): Promise<void>;
    type(text: string): Promise<void>;
    answerFileQuestions(path: string): Promise<void>;
    keepDownloadsIn(folder: string): Promise<void>;
    otherTab(): Promise<TestBrowser>;
    closeTab(): Promise<void>;
    killed(): Promise<void>;
    close(): Promise<void>;
}

export interface InstalledBrowser {
    readonly name: string;
    start(keptProfileOrNullForNew: string | null): Promise<TestBrowser>;
}

export const TEST_WINDOW = {width: 1400, height: 763};
export const KEY_HOLD_MS = 60;

export const NEW_PROFILE = null;

export async function usingBrowser<Result>(installed: InstalledBrowser, use: (browser: TestBrowser) => Promise<Result>, keptProfileOrNullForNew: string | null = NEW_PROFILE): Promise<Result> {
    const browser = await installed.start(keptProfileOrNullForNew);
    try {
        return await use(browser);
    } finally {
        await browser.close();
    }
}
