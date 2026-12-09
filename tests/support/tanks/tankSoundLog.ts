import {readdirSync, readFileSync} from "fs";
import {join} from "path";
import type {World} from "../../../src/engine/core";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../../src/engine/audio";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";

const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "tanks", "sounds");
const WAV_SUFFIX = ".wav";
const NO_PLAYS = 0;
const UNMATCHED_FILE = "unmatched";

export interface PlayedSound {
    readonly file: string;
    readonly voice: number;
    readonly gain: number;
    readonly pan: number;
    readonly loop: boolean;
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
    private readonly plays: PlayedSound[] = [];
    private readonly voiceGains = new Map<number, number[]>();
    private readonly mostPlaysInOneFrame = new Map<string, number>();

    public install(world: World): void {
        world.resources.getOrCreate(HostCommands).player = this.player;
    }

    public drain(): void {
        for (const batch of this.player.batches) {
            const playsThisFrame = new Map<string, number>();
            this.reader.reset(batch);
            while (this.reader.next()) {
                if (this.reader.channel !== AUDIO_CHANNEL_NAME) continue;
                const command = readAudioCommand(this.reader);
                if (command.kind === "loadClip") this.clipFiles.set(command.clip, this.fileOf(new Uint8Array(command.bytes)));
                else if (command.kind === "setVoiceGain") this.voiceGains.set(command.voice, [...this.voiceGains.get(command.voice) ?? [], command.gain]);
                else if (command.kind === "play") {
                    const file = this.clipFiles.get(command.clip) ?? UNMATCHED_FILE;
                    this.plays.push({file, voice: command.voice, gain: command.gain, pan: command.pan, loop: command.loop});
                    playsThisFrame.set(file, (playsThisFrame.get(file) ?? NO_PLAYS) + 1);
                }
            }
            for (const [file, count] of playsThisFrame) this.mostPlaysInOneFrame.set(file, Math.max(count, this.mostPlaysInOneFrame.get(file) ?? NO_PLAYS));
        }
        this.player.clear();
    }

    public playsOf(file: string): PlayedSound[] {
        this.drain();
        return this.plays.filter(play => play.file === file);
    }

    public gainsSetOn(voice: number): readonly number[] {
        this.drain();
        return this.voiceGains.get(voice) ?? [];
    }

    public mostPlaysOfOneSoundInOneFrame(): number {
        this.drain();
        return Math.max(NO_PLAYS, ...this.mostPlaysInOneFrame.values());
    }

    public unmatchedPlayCount(): number {
        return this.playsOf(UNMATCHED_FILE).length;
    }

    private fileOf(bytes: Uint8Array): string {
        for (const [file, expected] of this.fileBytes) if (sameBytes(bytes, expected)) return file;
        return UNMATCHED_FILE;
    }
}
