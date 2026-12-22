import {readdirSync, readFileSync} from "fs";
import {join} from "path";
import type {World} from "../../../src/engine/core";
import {Input} from "../../../src/engine/input";
import type {InputEvent} from "../../../src/engine/input";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../../src/engine/audio";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {GAMEPAD_CHANNEL_NAME} from "../../../src/engine/input/gamepadCommands";
import {readGamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";
import type {GamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";

const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "tanks", "sounds");
const WAV_SUFFIX = ".wav";
const NO_PLAYS = 0;
const UNMATCHED_FILE = "unmatched";
const DESKTOP_WINDOW: InputEvent = {type: "windowState", fullscreen: false, fullscreenSwitchable: false, fullscreenNeedsPlayerAction: false};

export interface PlayedSound {
    readonly file: string;
    readonly voice: number;
    readonly gain: number;
    readonly pan: number;
    readonly loop: boolean;
    readonly bus: number;
}

export interface BusGain {
    readonly bus: number;
    readonly gain: number;
}

interface PlayRecord {
    readonly clip: number;
    readonly voice: number;
    readonly gain: number;
    readonly pan: number;
    readonly loop: boolean;
    readonly bus: number;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

export class TankSoundLog {
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly fileBytes = new Map<string, Uint8Array>(readdirSync(SOUNDS_DIRECTORY)
        .filter(file => file.endsWith(WAV_SUFFIX))
        .map(file => [file, new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)))]));
    private readonly clipFiles = new Map<number, string>();
    private readonly plays: PlayRecord[] = [];
    private readonly voiceGains = new Map<number, number[]>();
    private readonly stoppedVoices = new Set<number>();
    private readonly busGains: BusGain[] = [];
    private readonly gamepadCommands: GamepadCommand[] = [];
    private mostPlaysInOneFrame = NO_PLAYS;

    public install(world: World): void {
        world.resources.getOrCreate(HostCommands).player = this.player;
        world.resources.getOrCreate(Input).enqueue(DESKTOP_WINDOW);
    }

    public drain(): void {
        for (const batch of this.player.batches) {
            const playsThisFrame = new Map<number, number>();
            this.reader.reset(batch);
            while (this.reader.next()) {
                if (this.reader.channel === GAMEPAD_CHANNEL_NAME) this.gamepadCommands.push(readGamepadCommand(this.reader));
                if (this.reader.channel !== AUDIO_CHANNEL_NAME) continue;
                const command = readAudioCommand(this.reader);
                if (command.kind === "loadClip") this.clipFiles.set(command.clip, this.fileOf(new Uint8Array(command.bytes)));
                else if (command.kind === "setVoiceGain") this.voiceGains.set(command.voice, [...this.voiceGains.get(command.voice) ?? [], command.gain]);
                else if (command.kind === "stop") this.stoppedVoices.add(command.voice);
                else if (command.kind === "setBusGain") this.busGains.push({bus: command.bus, gain: command.gain});
                else if (command.kind === "play") {
                    this.plays.push({clip: command.clip, voice: command.voice, gain: command.gain, pan: command.pan, loop: command.loop, bus: command.bus});
                    playsThisFrame.set(command.clip, (playsThisFrame.get(command.clip) ?? NO_PLAYS) + 1);
                }
            }
            this.mostPlaysInOneFrame = Math.max(this.mostPlaysInOneFrame, ...playsThisFrame.values());
        }
        this.player.clear();
    }

    public allPlays(): PlayedSound[] {
        this.drain();
        return this.plays.map(play => ({...play, file: this.clipFiles.get(play.clip) ?? UNMATCHED_FILE}));
    }

    public playsOf(file: string): PlayedSound[] {
        return this.allPlays().filter(play => play.file === file);
    }

    public gainsSetOn(voice: number): readonly number[] {
        this.drain();
        return this.voiceGains.get(voice) ?? [];
    }

    public lastGainOf(play: PlayedSound): number {
        const gains = this.gainsSetOn(play.voice);
        return gains.length === NO_PLAYS ? play.gain : gains[gains.length - 1];
    }

    public isStopped(voice: number): boolean {
        this.drain();
        return this.stoppedVoices.has(voice);
    }

    public busGainCount(): number {
        this.drain();
        return this.busGains.length;
    }

    public busGainsSince(count: number): readonly BusGain[] {
        this.drain();
        return this.busGains.slice(count);
    }

    public gamepadCommandCount(): number {
        this.drain();
        return this.gamepadCommands.length;
    }

    public gamepadCommandsSince(count: number): readonly GamepadCommand[] {
        this.drain();
        return this.gamepadCommands.slice(count);
    }

    public mostPlaysOfOneSoundInOneFrame(): number {
        this.drain();
        return this.mostPlaysInOneFrame;
    }

    public unmatchedPlayCount(): number {
        return this.playsOf(UNMATCHED_FILE).length;
    }

    private fileOf(bytes: Uint8Array): string {
        for (const [file, expected] of this.fileBytes) if (sameBytes(bytes, expected)) return file;
        return UNMATCHED_FILE;
    }
}
