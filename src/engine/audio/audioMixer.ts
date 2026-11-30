import {Resource} from "../core/resource";
import {FULL_VOLUME} from "./audioDefaults";

export class AudioBus {
    public name = "";
    public volume = FULL_VOLUME;
    public muted = false;
}

export class AudioMixer extends Resource {
    public volume = FULL_VOLUME;
    public muted = false;
    public buses: AudioBus[] = [];
}
