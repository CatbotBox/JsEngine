import type {WebAudioContext} from "../../engine/audio/webAudioContext";

export const PLAY_ELEMENT_ID = "play";

const PLAY_SELECTOR = `#${PLAY_ELEMENT_ID}`;
const EARLY_START_KEY = "jsengineEarlyStart";
const CLICK_EVENT = "click";
const CAPTURE = {capture: true};

export interface EarlyClick {
    readonly target: unknown;
}

interface EarlyStart {
    clicked: boolean;
    audioContextOrNone: WebAudioContext | undefined;
    stopWatching(): void;
}

export interface EarlyStartView {
    readonly AudioContext?: new () => WebAudioContext;
    [EARLY_START_KEY]?: EarlyStart;
    addEventListener(type: typeof CLICK_EVENT, listener: (event: EarlyClick) => void, options: {readonly capture: boolean}): void;
    removeEventListener(type: typeof CLICK_EVENT, listener: (event: EarlyClick) => void, options: {readonly capture: boolean}): void;
}

function ignoreRefusal(): void {
}

function isOnPlayElement({target}: EarlyClick): boolean {
    return ((target as Partial<Element> | null)?.closest?.(PLAY_SELECTOR) ?? null) !== null;
}

function resumedAudioContextOrNone({AudioContext: Context}: EarlyStartView): WebAudioContext | undefined {
    if (Context === undefined) return undefined;
    try {
        const context = new Context();
        context.resume().catch(ignoreRefusal);
        return context;
    } catch {
        return undefined;
    }
}

export function watchEarlyClick(view: EarlyStartView): void {
    const clicked = (event: EarlyClick): void => {
        if (!isOnPlayElement(event)) return;
        early.stopWatching();
        early.clicked = true;
        early.audioContextOrNone = resumedAudioContextOrNone(view);
    };
    const early: EarlyStart = {
        clicked: false,
        audioContextOrNone: undefined,
        stopWatching: () => view.removeEventListener(CLICK_EVENT, clicked, CAPTURE),
    };
    view[EARLY_START_KEY] = early;
    view.addEventListener(CLICK_EVENT, clicked, CAPTURE);
}

export function takeEarlyClick(view: EarlyStartView): boolean {
    const early = view[EARLY_START_KEY];
    early?.stopWatching();
    return early?.clicked === true;
}

export function claimEarlyAudioContext(view: EarlyStartView): WebAudioContext | undefined {
    const early = view[EARLY_START_KEY], context = early?.audioContextOrNone;
    if (early !== undefined) early.audioContextOrNone = undefined;
    return context;
}

export function closeUnclaimedAudioContext(view: EarlyStartView): void {
    claimEarlyAudioContext(view)?.close().catch(ignoreRefusal);
    delete view[EARLY_START_KEY];
}
