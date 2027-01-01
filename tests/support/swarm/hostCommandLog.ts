import {readFileSync} from "fs";
import {join} from "path";
import type {DebugWorld} from "../../../src/engine/core";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../../src/engine/audio";
import {ANY_PAD} from "../../../src/engine/input";
import {GAMEPAD_CHANNEL_NAME} from "../../../src/engine/input/gamepadCommands";
import {readGamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";
import type {GamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";
import type {RumbleConfig} from "../../../demo/swarm/generated/resources";
import {NO_PLAYS} from "./testConstants";

const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "swarm", "sounds");
export const CORE_SOUND_FILES = ["shoot.wav", "hit.wav", "bomb.wav", "waveStart.wav", "gameOver.wav", "musicTitle.ogg", "musicGameplay.ogg"] as const;
export const ENEMY_SOUND_FILES = ["enemyShot.wav", "burst.wav"] as const;
export const BOSS_SOUND_FILES = ["bossWarning.wav", "bossDefeated.wav", "musicBoss.ogg"] as const;
const CUE_SOUND_FILES = ["uiNavigate.wav", "uiConfirm.wav", "augmentOffered.wav", "augmentPicked.wav", "reroll.wav", "skip.wav", "unlock.wav", "bossIntro.wav", "heartbeat.wav", "newHighScore.wav"] as const;
const SOUND_FILES = [...CORE_SOUND_FILES, ...ENEMY_SOUND_FILES, ...BOSS_SOUND_FILES, ...CUE_SOUND_FILES] as const;
export const UNMATCHED_CLIP = "unmatched";

type SoundFile = typeof SOUND_FILES[number];
type ClipFile = SoundFile | typeof UNMATCHED_CLIP;

export const SOUND_VARIANT_FILES: ReadonlyMap<SoundFile, readonly string[]> = new Map<SoundFile, readonly string[]>([
    ["shoot.wav", ["shoot2.wav", "shoot3.wav"]],
    ["hit.wav", ["hit2.wav", "hit3.wav"]],
    ["enemyShot.wav", ["enemyShot2.wav", "enemyShot3.wav"]],
    ["burst.wav", ["burst2.wav", "burst3.wav"]],
]);

interface PlayedClip {
    readonly clip: number;
    readonly voice: number;
    readonly loop: boolean;
    readonly gain: number;
    readonly rate: number;
    readonly file: string;
}

interface ClipMatch {
    readonly sound: ClipFile;
    readonly file: string;
}

const UNMATCHED: ClipMatch = {sound: UNMATCHED_CLIP, file: UNMATCHED_CLIP};

function bytesOf(file: string): Uint8Array {
    return new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)));
}

interface SoundFileBytes {
    readonly sound: SoundFile;
    readonly bytes: Uint8Array;
}

function soundFileBytes(): Map<string, SoundFileBytes> {
    const files = new Map<string, SoundFileBytes>();
    for (const sound of SOUND_FILES) {
        files.set(sound, {sound, bytes: bytesOf(sound)});
        for (const variant of SOUND_VARIANT_FILES.get(sound) ?? []) files.set(variant, {sound, bytes: bytesOf(variant)});
    }
    return files;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

export function rumbleOf(config: RumbleConfig): GamepadCommand {
    return {kind: "rumble", pad: ANY_PAD, durationMs: config.durationMs, strongMagnitude: config.strongMagnitude, weakMagnitude: config.weakMagnitude};
}

export function describeCommands(commands: readonly GamepadCommand[]): string {
    return JSON.stringify(commands);
}

export function areOnly(commands: readonly GamepadCommand[], expected: GamepadCommand): boolean {
    return commands.length === 1 && JSON.stringify(commands[0]) === JSON.stringify(expected);
}

export class SwarmHostCommandLog {
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly fileBytes = soundFileBytes();
    private readonly clipFiles = new Map<number, ClipMatch>();
    private readonly plays: PlayedClip[] = [];
    private readonly gamepadCommands: GamepadCommand[] = [];
    private readonly stoppedVoices = new Set<number>();
    private readonly mostPlaysInOneFrame = new Map<number, number>();

    public install(world: DebugWorld): void {
        world.resources.getOrCreate(HostCommands).player = this.player;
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
                else if (command.kind === "stop") this.stoppedVoices.add(command.voice);
                else if (command.kind === "play") {
                    this.plays.push({clip: command.clip, voice: command.voice, loop: command.loop, gain: command.gain, rate: command.rate, file: this.clipFiles.get(command.clip)?.file ?? UNMATCHED_CLIP});
                    playsThisFrame.set(command.clip, (playsThisFrame.get(command.clip) ?? NO_PLAYS) + 1);
                }
            }
            for (const [clip, count] of playsThisFrame) this.mostPlaysInOneFrame.set(clip, Math.max(count, this.mostPlaysInOneFrame.get(clip) ?? NO_PLAYS));
        }
        this.player.clear();
    }

    public gamepadCommandCount(): number {
        return this.gamepadCommands.length;
    }

    public gamepadCommandsSince(count: number): GamepadCommand[] {
        return this.gamepadCommands.slice(count);
    }

    public playCount(): number {
        return this.plays.length;
    }

    public playsOf(file: SoundFile): PlayedClip[] {
        return this.plays.filter(play => this.clipFiles.get(play.clip)?.sound === file);
    }

    public mostPlaysInOneFrameOf(file: SoundFile): number {
        let most = NO_PLAYS;
        for (const [clip, count] of this.mostPlaysInOneFrame) if (this.clipFiles.get(clip)?.sound === file) most = Math.max(most, count);
        return most;
    }

    public isStopped(voice: number): boolean {
        return this.stoppedVoices.has(voice);
    }

    public loadedFiles(): ClipFile[] {
        return [...this.clipFiles.values()].map(match => match.sound);
    }

    private fileOf(bytes: Uint8Array): ClipMatch {
        for (const [file, expected] of this.fileBytes) if (sameBytes(bytes, expected.bytes)) return {sound: expected.sound, file};
        return UNMATCHED;
    }
}
