import {AUDIO_CHANNEL_NAME} from "../../engine/audio/audioCommands";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {watchPlayerInput} from "./playerInputWatch";
import type {PlayerInputWindow} from "./playerInputWatch";
import {WebAudioPlayer} from "./webAudioPlayer";
import type {WebAudioContext} from "./webAudioPlayer";

export type WebAudioContextFactory = () => WebAudioContext | undefined;

export interface WebAudioPageFeature extends PageHostFeature {
    readonly player: WebAudioPlayer | undefined;

    unlock(): void;
    unlockOnceAllowed(): void;
}

export type PlayerInputWatcher = (onInput: () => void) => () => void;

const NO_AUDIO_MESSAGE = "This browser has no Web Audio (AudioContext); the game stays silent";

export function createBrowserAudioContext(): WebAudioContext | undefined {
    return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}

function watchPageInput(onInput: () => void): () => void {
    return watchPlayerInput(window as unknown as PlayerInputWindow, onInput);
}

function watchesNothing(): void {
}

export function createWebAudioPageFeature(createContext: WebAudioContextFactory, watchInput: PlayerInputWatcher = watchPageInput): WebAudioPageFeature {
    let stopWatchingInput = watchesNothing;
    let player: WebAudioPlayer | undefined;
    let unavailable = false;
    const playerOrUndefined = (): WebAudioPlayer | undefined => {
        if (player !== undefined || unavailable) return player;
        const context = createContext();
        if (context === undefined) {
            unavailable = true;
            console.warn(NO_AUDIO_MESSAGE);
            return undefined;
        }
        return player = new WebAudioPlayer(context);
    };
    return {
        get player(): WebAudioPlayer | undefined {
            return player;
        },
        unlock: () => playerOrUndefined()?.resume(),
        unlockOnceAllowed: () => {
            const lockedPlayer = playerOrUndefined();
            if (lockedPlayer === undefined) return;
            stopWatchingInput = watchInput(() => lockedPlayer.tryUnlock());
            lockedPlayer.lockUntilAllowed(() => stopWatchingInput());
        },
        install: (context: PageHostContext) => {
            const unhandle = hostCommandRouterOf(context.page).handle(AUDIO_CHANNEL_NAME, reader => playerOrUndefined()?.play(reader));
            return () => {
                unhandle();
                stopWatchingInput();
                player?.close();
                player = undefined;
            };
        },
    };
}

export const webAudioPageFeature: PageHostFeature = createWebAudioPageFeature(createBrowserAudioContext);
