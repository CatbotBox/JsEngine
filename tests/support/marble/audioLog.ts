import {readFileSync, readdirSync} from "fs";
import {join, resolve} from "path";
import type {DebugWorld} from "../../../src/engine/core";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../../src/engine/audio";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";

const SOUNDS_DIRECTORY = resolve(__dirname, "..", "..", "..", "demo", "marble", "sounds");
const NOTHING = 0;
const UNKNOWN_FILE = "?";

export interface Play {
    readonly file: string;
    readonly voice: number;
    readonly gain: number;
    readonly loop: boolean;
}

export class MarbleAudioLog {
    public readonly plays: Play[] = [];
    public voiceGainChanges = NOTHING;
    public voiceRateChanges = NOTHING;
    public lastVoiceGain = NOTHING;
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly clipFiles = new Map<number, string>();
    private readonly soundFiles = readdirSync(SOUNDS_DIRECTORY).map(file => ({file, bytes: new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)))}));

    public install(world: DebugWorld): void {
        world.resources.getOrCreate(HostCommands).player = this.player;
    }

    public drain(): void {
        for (const batch of this.player.batches) {
            this.reader.reset(batch);
            while (this.reader.next()) {
                if (this.reader.channel !== AUDIO_CHANNEL_NAME) continue;
                const command = readAudioCommand(this.reader);
                if (command.kind === "loadClip") this.clipFiles.set(command.clip, this.fileOf(new Uint8Array(command.bytes)));
                else if (command.kind === "play") this.plays.push({file: this.clipFiles.get(command.clip) ?? UNKNOWN_FILE, voice: command.voice, gain: command.gain, loop: command.loop});
                else if (command.kind === "setVoiceGain") {
                    this.voiceGainChanges++;
                    this.lastVoiceGain = command.gain;
                } else if (command.kind === "setVoiceRate") this.voiceRateChanges++;
            }
        }
        this.player.clear();
    }

    public playsOf(file: string): Play[] {
        return this.plays.filter(play => play.file === file);
    }

    private fileOf(bytes: Uint8Array): string {
        return this.soundFiles.find(sound => sound.bytes.length === bytes.length && sound.bytes.every((byte, i) => byte === bytes[i]))?.file ?? UNKNOWN_FILE;
    }
}
