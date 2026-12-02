import {Component} from "@jsengine/engine/core";

const AUDIO_DEMO_CATEGORY = "Audio demo";
const DEFAULT_MOVE_STEP_UNITS = 4;
const DEFAULT_VOLUME_STEP = 0.1;

export class HumEmitter extends Component {
    public static readonly category = AUDIO_DEMO_CATEGORY;

    public moveStepUnits = DEFAULT_MOVE_STEP_UNITS;
    public playing = false;
}

export class BeepEmitter extends Component {
    public static readonly category = AUDIO_DEMO_CATEGORY;
}

export class MusicVolumeReadout extends Component {
    public static readonly category = AUDIO_DEMO_CATEGORY;

    public busName = "music";
    public volumeStep = DEFAULT_VOLUME_STEP;
}
