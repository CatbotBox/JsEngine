import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {AudioMixer, AudioOneShot, AudioSource} from "@jsengine/engine/audio";
import type {AudioBus} from "@jsengine/engine/audio";
import {Input, Key} from "@jsengine/engine/input";
import {Vec, Vec3} from "@jsengine/engine/math";
import type {ReadonlyVec3} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import {BeepEmitter, HumEmitter, MusicVolumeReadout} from "./components";

const ONE_SHOT_BUS = "sfx";
const NO_STEP = 0;
const ONE_STEP = 1;
const MIN_VOLUME = 0;
const MAX_VOLUME = 1;
const PERCENT = 100;
const NEVER_SHOWN_VOLUME = -1;
const NO_BUS_NAME = "";

const HUM_COLUMNS = {read: {hum: HumEmitter}, write: {position: LocalPosition}};
const HUM_TOGGLE_COLUMNS = {write: {hum: HumEmitter, source: AudioSource}};
const BEEP_PLAY_COLUMNS = {read: {beep: BeepEmitter}, write: {source: AudioSource}};
const BEEP_CLIP_COLUMNS = {read: {beep: BeepEmitter}, write: {source: AudioSource}};
const HUM_POSITION_COLUMNS = {read: {hum: HumEmitter, position: LocalPosition}};
const READOUT_SETTINGS_COLUMNS = {read: {readout: MusicVolumeReadout}};
const READOUT_TEXT_COLUMNS = {read: {readout: MusicVolumeReadout}, write: {text: UiText}};

function stepOf(input: Input, forward: Key, backward: Key): number {
    return (input.keyPressed(forward) ? ONE_STEP : NO_STEP) - (input.keyPressed(backward) ? ONE_STEP : NO_STEP);
}

function clampedVolume(volume: number): number {
    return Math.round(Math.min(MAX_VOLUME, Math.max(MIN_VOLUME, volume)) * PERCENT) / PERCENT;
}

function busNamed(mixer: AudioMixer, name: string): AudioBus {
    const buses = mixer.buses;
    for (let i = 0; i < buses.length; i++) if (buses[i].name === name) return buses[i];
    throw new Error(`AudioMixer defines no "${name}" bus; add it to assets/audio.asset.json`);
}

export function musicVolumeText(volume: number): string {
    return `Music volume: ${Math.round(volume * PERCENT)}%`;
}

export class AudioDemoSystem extends System {
    private readonly hums = this.createEntityQuery([HumEmitter, LocalPosition, AudioSource]);
    private readonly beeps = this.createEntityQuery([BeepEmitter, AudioSource]);
    private readonly readouts = this.createEntityQuery([MusicVolumeReadout, UiText]);
    private readonly oneShotPosition = Vec3.alloc();
    private shownVolume = NEVER_SHOWN_VOLUME;
    private moveSteps = NO_STEP;
    private volumeSteps = NO_STEP;
    private busName = NO_BUS_NAME;
    private volumeStep = NO_STEP;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const world = this.world, input = world.resources.getOrCreate(Input);
        if (input.keyPressed(Key.Escape)) {
            world.requestQuit();
            return;
        }
        this.moveSteps = stepOf(input, Key.Right, Key.Left);
        if (this.moveSteps !== NO_STEP) this.hums.stream(HUM_COLUMNS).consume(this.moveHum);
        if (input.keyPressed(Key.M)) this.hums.stream(HUM_TOGGLE_COLUMNS).consume(this.toggleHum);
        if (input.keyPressed(Key.Space)) this.beeps.stream(BEEP_PLAY_COLUMNS).consume(this.playBeep);
        if (input.keyPressed(Key.O)) {
            this.hums.stream(HUM_POSITION_COLUMNS).consume(this.readHumPosition);
            this.beeps.stream(BEEP_CLIP_COLUMNS).consume(this.playBeepAtHum);
        }
        this.volumeSteps = stepOf(input, Key.Up, Key.Down);
        this.readouts.stream(READOUT_SETTINGS_COLUMNS).consume(this.readReadoutSettings);
        if (this.busName === NO_BUS_NAME) return;
        const bus = busNamed(world.resources.get(AudioMixer), this.busName);
        if (this.volumeSteps !== NO_STEP) bus.volume = clampedVolume(bus.volume + this.volumeSteps * this.volumeStep);
        if (bus.volume === this.shownVolume) return;
        this.shownVolume = bus.volume;
        this.readouts.stream(READOUT_TEXT_COLUMNS).consume(this.showVolume);
    }

    private readonly moveHum = ({hum, position}: {readonly hum: Pick<HumEmitter, "moveStepUnits">, readonly position: Pick<LocalPosition, "x">}): void => {
        position.x += this.moveSteps * hum.moveStepUnits;
    };

    private readonly toggleHum = ({hum, source}: {readonly hum: Pick<HumEmitter, "playing">, readonly source: Pick<AudioSource, "play" | "stop">}): void => {
        hum.playing = !hum.playing;
        if (hum.playing) source.play();
        else source.stop();
    };

    private readonly playBeep = ({source}: {readonly source: Pick<AudioSource, "play">}): void => {
        source.play();
    };

    private readonly readHumPosition = ({position}: {readonly position: {readonly xyz: ReadonlyVec3}}): void => {
        Vec.copy(this.oneShotPosition, position.xyz);
    };

    private readonly playBeepAtHum = ({source}: {readonly source: Pick<AudioSource, "clip">}): void => {
        if (source.clip !== undefined) AudioOneShot.play(this.world, source.clip, {bus: ONE_SHOT_BUS, position: this.oneShotPosition});
    };

    private readonly readReadoutSettings = ({readout}: {readonly readout: Readonly<MusicVolumeReadout>}): void => {
        this.busName = readout.busName;
        this.volumeStep = readout.volumeStep;
    };

    private readonly showVolume = ({text}: {readonly text: Pick<UiText, "text">}): void => {
        text.text = musicVolumeText(this.shownVolume);
    };
}
