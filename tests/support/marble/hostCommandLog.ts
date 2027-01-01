import {readFileSync, readdirSync} from "fs";
import {join, resolve} from "path";
import type {DebugWorld} from "../../../src/engine/core";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../../src/engine/audio";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {HOST_WINDOW_CHANNEL_NAME, readHostWindowCommand} from "../../../src/engine/hostWindow";
import {TOUCH_CONTROLS_CHANNEL_NAME} from "../../../src/engine/input";
import {GAMEPAD_CHANNEL_NAME} from "../../../src/engine/input/gamepadCommands";
import {readGamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";
import {readTouchControlsCommand} from "../../../src/engine/input/touchControlsCommandDecoding";
import type {TouchControlsCommand, TouchControlsLayout} from "../../../src/engine/input/touchControlsCommandDecoding";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";

const SOUNDS_DIRECTORY = resolve(__dirname, "..", "..", "..", "demo", "marble", "sounds");
const SOUND_EXTENSIONS = [".wav", ".ogg"];
const TAKE_NUMBER = /\d(?=\.wav$)/;
const NOTHING = 0;
const UNKNOWN_FILE = "?";
const NO_GAINS: readonly number[] = [];

export interface Play {
    readonly file: string;
    readonly voice: number;
    readonly gain: number;
    readonly loop: boolean;
    readonly bus: number;
}

export interface BusGain {
    readonly bus: number;
    readonly gain: number;
}

export interface Rumble {
    readonly durationMs: number;
    readonly strongMagnitude: number;
    readonly weakMagnitude: number;
}

export class MarbleHostCommandLog {
    public readonly plays: Play[] = [];
    public readonly rumbles: Rumble[] = [];
    public readonly busGains: BusGain[] = [];
    public readonly fullscreenRequests: boolean[] = [];
    public readonly touchLayouts: TouchControlsLayout[] = [];
    public readonly touchCommands: TouchControlsCommand[] = [];
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly clipFiles = new Map<number, string>();
    private readonly voiceGains = new Map<number, number[]>();
    private readonly voiceRates = new Map<number, number>();
    private readonly stoppedVoices = new Set<number>();
    private readonly soundFiles = readdirSync(SOUNDS_DIRECTORY).filter(file => SOUND_EXTENSIONS.some(extension => file.endsWith(extension)))
        .map(file => ({file, bytes: new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)))}));

    public install(world: DebugWorld): void {
        world.resources.getOrCreate(HostCommands).player = this.player;
    }

    public drain(): void {
        for (const batch of this.player.batches) {
            this.reader.reset(batch);
            while (this.reader.next()) {
                if (this.reader.channel === AUDIO_CHANNEL_NAME) this.readAudio();
                else if (this.reader.channel === GAMEPAD_CHANNEL_NAME) this.readGamepad();
                else if (this.reader.channel === TOUCH_CONTROLS_CHANNEL_NAME) this.readTouchControls();
                else if (this.reader.channel === HOST_WINDOW_CHANNEL_NAME) this.readHostWindow();
            }
        }
        this.player.clear();
    }

    public playsOf(file: string): Play[] {
        return this.plays.filter(play => play.file === file);
    }

    public latestPlayOf(file: string): Play | undefined {
        const plays = this.playsOf(file);
        return plays[plays.length - 1];
    }

    public gainsOf(voice: number): readonly number[] {
        return this.voiceGains.get(voice) ?? NO_GAINS;
    }

    public gainOf(voice: number): number {
        const gains = this.gainsOf(voice);
        return gains.length === NOTHING ? Number.NaN : gains[gains.length - 1];
    }

    public latestGainOf(file: string): number {
        const play = this.latestPlayOf(file);
        return play === undefined ? NOTHING : this.gainOf(play.voice);
    }

    public gainChangesOf(file: string): number {
        return this.playsOf(file).reduce((changes, play) => changes + this.gainsOf(play.voice).length - 1, NOTHING);
    }

    public rateChangesOf(file: string): number {
        return this.playsOf(file).reduce((changes, play) => changes + (this.voiceRates.get(play.voice) ?? NOTHING), NOTHING);
    }

    public latestBusGainOf(bus: number): number {
        for (let i = this.busGains.length - 1; i >= 0; i--) if (this.busGains[i].bus === bus) return this.busGains[i].gain;
        return Number.NaN;
    }

    public isStopped(voice: number): boolean {
        return this.stoppedVoices.has(voice);
    }

    private readAudio(): void {
        const command = readAudioCommand(this.reader);
        if (command.kind === "loadClip") this.clipFiles.set(command.clip, this.fileOf(new Uint8Array(command.bytes)));
        else if (command.kind === "play") {
            const file = this.clipFiles.get(command.clip) ?? UNKNOWN_FILE;
            this.plays.push({file, voice: command.voice, gain: command.gain, loop: command.loop, bus: command.bus});
            this.voiceGains.set(command.voice, [command.gain]);
        } else if (command.kind === "setVoiceGain") this.voiceGains.get(command.voice)?.push(command.gain);
        else if (command.kind === "setVoiceRate") this.voiceRates.set(command.voice, (this.voiceRates.get(command.voice) ?? NOTHING) + 1);
        else if (command.kind === "stop") this.stoppedVoices.add(command.voice);
        else if (command.kind === "setBusGain") this.busGains.push({bus: command.bus, gain: command.gain});
    }

    private readGamepad(): void {
        const command = readGamepadCommand(this.reader);
        if (command.kind === "rumble") this.rumbles.push({durationMs: command.durationMs, strongMagnitude: command.strongMagnitude, weakMagnitude: command.weakMagnitude});
    }

    private readTouchControls(): void {
        const command = readTouchControlsCommand(this.reader);
        this.touchCommands.push(command);
        if (command.kind === "showLayout") this.touchLayouts.push(command.layout);
    }

    private readHostWindow(): void {
        const command = readHostWindowCommand(this.reader);
        if (command.kind === "setFullscreen") this.fullscreenRequests.push(command.fullscreen);
    }

    private fileOf(bytes: Uint8Array): string {
        return this.soundFiles.find(sound => sound.bytes.length === bytes.length && sound.bytes.every((byte, i) => byte === bytes[i]))?.file.replace(TAKE_NUMBER, "") ?? UNKNOWN_FILE;
    }
}
