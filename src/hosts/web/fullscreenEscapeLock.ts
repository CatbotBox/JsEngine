import type {FullscreenSwitch} from "./hostWindowPage";

const ESCAPE_CODES: readonly string[] = ["Escape"];

export interface KeyboardLock {
    lock(codes: readonly string[]): Promise<void>;
    unlock(): void;
}

function leaveEscapeToBrowser(): void {
}

function stopNothing(): void {
}

export function keyboardLockOf(navigator: object): KeyboardLock | undefined {
    return (navigator as {readonly keyboard?: KeyboardLock}).keyboard;
}

export function lockEscapeInFullscreen(fullscreen: FullscreenSwitch, keyboardOrUndefined: KeyboardLock | undefined): () => void {
    if (typeof keyboardOrUndefined?.lock !== "function") return stopNothing;
    const keyboard = keyboardOrUndefined;
    let stopped = false;
    const follow = async (): Promise<void> => {
        const locks = await fullscreen.current();
        if (stopped) return;
        if (locks) await keyboard.lock(ESCAPE_CODES);
        else keyboard.unlock();
    };
    const followQuietly = (): void => void follow().catch(leaveEscapeToBrowser);
    const stopWatching = fullscreen.onChange(followQuietly);
    followQuietly();
    return () => {
        stopped = true;
        stopWatching();
        keyboard.unlock();
    };
}
