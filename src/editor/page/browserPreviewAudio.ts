import type {WebAudioContext} from "../../engine/audio/webAudioContext";

export function createBrowserPreviewContext(): WebAudioContext | undefined {
    return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}
