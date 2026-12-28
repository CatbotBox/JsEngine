import type {WebAudioContext} from "../../../engine/audio/webAudioContext";
import {FakeDomTarget} from "./fakeDomTarget";

export type AudioContextClass = new () => WebAudioContext;

const CLICK_EVENT = "click";
const PLAY_SELECTOR = "#play";

const INSIDE_PLAY = {closest: (selector: string) => selector === PLAY_SELECTOR ? {} : null};
const OUTSIDE_PLAY = {closest: () => null};

export class EarlyStartPage extends FakeDomTarget {
    public AudioContext?: AudioContextClass;

    public tapPlay(): void {
        this.dispatch(CLICK_EVENT, {target: INSIDE_PLAY});
    }

    public tapElsewhere(): void {
        this.dispatch(CLICK_EVENT, {target: OUTSIDE_PLAY});
        this.dispatch(CLICK_EVENT, {target: this});
        this.dispatch(CLICK_EVENT, {target: null});
    }

    public get clickListeners(): number {
        return this.listenersOf(CLICK_EVENT).length;
    }
}

export function audioContextClassOf(create: () => WebAudioContext): AudioContextClass {
    return class {
        public constructor() {
            return create();
        }
    } as unknown as AudioContextClass;
}
