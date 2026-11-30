import {AUDIO_CHANNEL_NAME} from "../../engine/audio/audioCommands";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {WebAudioPlayer} from "./webAudioPlayer";
import type {WebAudioContext} from "./webAudioPlayer";

export type WebAudioContextFactory = () => WebAudioContext | undefined;

const NO_AUDIO_MESSAGE = "This browser has no Web Audio (AudioContext); the game stays silent";

function nothingToUninstall(): void {
}

export function createBrowserAudioContext(): WebAudioContext | undefined {
    return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}

export function createWebAudioPageFeature(createContext: WebAudioContextFactory): PageHostFeature {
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
        unlock: () => playerOrUndefined()?.resume(),
        install: (context: PageHostContext) => {
            const installed = playerOrUndefined();
            if (installed === undefined) return nothingToUninstall;
            const unhandle = hostCommandRouterOf(context.page).handle(AUDIO_CHANNEL_NAME, reader => installed.play(reader));
            return () => {
                unhandle();
                installed.close();
                if (player === installed) player = undefined;
            };
        },
    };
}

export const webAudioPageFeature: PageHostFeature = createWebAudioPageFeature(createBrowserAudioContext);
