import {AUDIO_CHANNEL_NAME} from "../../engine/audio/audioCommands";
import {claimEarlyAudioContext} from "./earlyPageStart";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {HostCommandReplier, ScopedHostCommandHandler} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {watchPlayerInput} from "./playerInputWatch";
import type {PlayerInputWindow} from "./playerInputWatch";
import {WebAudioPlayer} from "./webAudioPlayer";
import type {WebAudioContext} from "./webAudioPlayer";

export type WebAudioContextFactory = () => WebAudioContext | undefined;

export interface WebAudioPageFeature extends PageHostFeature {
    unlock(): void;
    unlockOnceAllowed(): void;
}

export type PlayerInputWatcher = (onInput: () => void) => () => void;

const NO_AUDIO_MESSAGE = "This browser has no Web Audio (AudioContext); the game stays silent";

export function createBrowserAudioContext(): WebAudioContext | undefined {
    const early = claimEarlyAudioContext(window);
    if (early !== undefined) return early;
    if (typeof AudioContext === "undefined") return undefined;
    try {
        return new AudioContext();
    } catch {
        return undefined;
    }
}

function watchPageInput(onInput: () => void): () => void {
    return watchPlayerInput(window as unknown as PlayerInputWindow, onInput);
}

function watchesNothing(): void {
}

function repliesToNobody(): void {
}

const SILENT_SCOPE: ScopedHostCommandHandler = {play: watchesNothing, close: watchesNothing};

export function createWebAudioPageFeature(createContext: WebAudioContextFactory, watchInput: PlayerInputWatcher = watchPageInput): WebAudioPageFeature {
    let stopWatchingInput = watchesNothing;
    let player: WebAudioPlayer | undefined;
    let unavailable = false;
    let reply: HostCommandReplier = repliesToNobody;
    const newPlayerOrNone = (replier: HostCommandReplier): WebAudioPlayer | undefined => {
        if (unavailable) return undefined;
        const context = createContext();
        if (context !== undefined) return new WebAudioPlayer(context, replier);
        unavailable = true;
        console.warn(NO_AUDIO_MESSAGE);
        return undefined;
    };
    const playerOrUndefined = (): WebAudioPlayer | undefined => player ??= newPlayerOrNone(each => reply(each));
    const openScope = (replier: HostCommandReplier): ScopedHostCommandHandler => {
        const scoped = newPlayerOrNone(replier);
        if (scoped === undefined) return SILENT_SCOPE;
        const stopWatching = watchInput(() => scoped.tryUnlock());
        scoped.lockUntilAllowed(stopWatching);
        return {
            play: reader => scoped.play(reader),
            close: () => {
                stopWatching();
                scoped.close();
            },
        };
    };
    return {
        unlock: () => playerOrUndefined()?.resume(),
        unlockOnceAllowed: () => {
            const lockedPlayer = playerOrUndefined();
            if (lockedPlayer === undefined) return;
            stopWatchingInput = watchInput(() => lockedPlayer.tryUnlock());
            lockedPlayer.lockUntilAllowed(() => stopWatchingInput());
        },
        install: (context: PageHostContext) => {
            reply = each => context.page.replyToHostCommands({...each, channel: AUDIO_CHANNEL_NAME});
            const unhandle = hostCommandRouterOf(context.page).handle(AUDIO_CHANNEL_NAME, reader => playerOrUndefined()?.play(reader), openScope);
            return () => {
                reply = repliesToNobody;
                unhandle();
                stopWatchingInput();
                player?.close();
                player = undefined;
            };
        },
    };
}

export const webAudioPageFeature: PageHostFeature = createWebAudioPageFeature(createBrowserAudioContext);
