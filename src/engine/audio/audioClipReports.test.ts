import {beforeEach, describe, expect, test} from "../testing/harness";
import {capturedConsole, consoleMessagesDuring} from "../testing/consoleCapture";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {takePlayedAudioCommands} from "../testing/playedAudioCommands";
import {createSystems} from "../core/createSystems";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {AudioClip} from "./audioClip";
import {AudioClipFetchTask} from "./audioClipFetchTask";
import {AUDIO_CHANNEL_NAME, AUDIO_REPLY_OPCODES} from "./audioCommands";
import {AudioSource} from "./audioSource";
import {AUDIO_SYSTEMS} from "./audioSystems";

const POP_PATH = "sounds/pop.wav";
const POP_BYTES = [1, 2, 3];
const POP_SECONDS = 1.5;
const FIRST_CLIP = 1;
const SECOND_CLIP = 2;
const FIRST_VOICE = 1;
const NOT_AUDIO = "not audio";

describe("what the host reports about clips and voices", () => {
    let world: World;
    let player: MemoryHostCommandPlayer;
    let commands: HostCommands;

    function report(opcode: number, fields: readonly number[], textOrNone?: string): void {
        commands.receive({channel: AUDIO_CHANNEL_NAME, opcode, fields, textOrNone});
    }

    function playedKinds(): unknown[] {
        world.step();
        return takePlayedAudioCommands(player).map(command => (command as {kind: string}).kind).filter(kind => kind !== "setBusGain");
    }

    async function settled(): Promise<void> {
        await new Promise<void>(done => setTimeout(done, 0));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        player = new MemoryHostCommandPlayer();
        createSystems(world, AUDIO_SYSTEMS);
        commands = world.resources.getOrCreate(HostCommands);
        commands.player = player;
        world.step();
        player.clear();
    });

    test("a loaded clip learns how long it is without being played, or why it cannot be played", () => {
        const pop = new AudioClip(POP_PATH, new Uint8Array(POP_BYTES)), broken = new AudioClip("sounds/broken.wav", new Uint8Array(POP_BYTES));
        AudioSource.loadClip(world, pop);
        AudioSource.loadClip(world, pop);
        AudioSource.loadClip(world, broken);
        expect([playedKinds(), pop.durationSeconds, broken.problem]).toEqual([["loadClip", "loadClip"], undefined, undefined]);
        report(AUDIO_REPLY_OPCODES.clipDecoded, [FIRST_CLIP, POP_SECONDS]);
        const warnings = consoleMessagesDuring("warn", () => report(AUDIO_REPLY_OPCODES.clipFailed, [SECOND_CLIP], NOT_AUDIO));
        expect([warnings.length, warnings[0].includes(broken.sourcePath), warnings[0].includes(NOT_AUDIO)]).toEqual([1, true, true]);
        expect([pop.durationSeconds, pop.problem, broken.durationSeconds, broken.problem]).toEqual([POP_SECONDS, undefined, undefined, NOT_AUDIO]);
    });

    test("a voice plays until it is stopped or the host says it ended; without a host player nothing ever plays", () => {
        const pop = new AudioClip(POP_PATH, new Uint8Array(POP_BYTES));
        const ending = AudioSource.playClip(world, pop), stopped = AudioSource.playClip(world, pop);
        expect([AudioSource.isClipPlaying(world, ending), AudioSource.isClipPlaying(world, stopped)]).toEqual([true, true]);
        AudioSource.stopClip(world, stopped);
        report(AUDIO_REPLY_OPCODES.voiceEnded, [FIRST_VOICE]);
        expect([AudioSource.isClipPlaying(world, ending), AudioSource.isClipPlaying(world, stopped)]).toEqual([false, false]);
        commands.player = undefined;
        expect(AudioSource.isClipPlaying(world, AudioSource.playClip(world, pop))).toBe(false);
    });

    test("a clip made with a fetcher is fetched when first needed, plays when it arrives, and is fetched again after it was unloaded", async () => {
        let fetches = 0;
        const pop = new AudioClip(POP_PATH, async () => {
            fetches++;
            return new Uint8Array(POP_BYTES);
        });
        AudioSource.playClip(world, pop);
        expect([playedKinds(), fetches]).toEqual([["play"], 1]);
        await settled();
        expect(playedKinds()).toEqual(["loadClip"]);
        AudioSource.unloadClip(world, pop);
        AudioSource.loadClip(world, pop);
        expect([playedKinds(), fetches]).toEqual([["unloadClip"], 2]);
    });

    test("unloading a clip that is still being fetched, or that could not be, leaves no trace of it", async () => {
        const refuse = async (): Promise<Uint8Array> => {
            throw new Error(NOT_AUDIO);
        };
        const slow = new AudioClip(POP_PATH, () => new Promise<Uint8Array>(() => undefined)), missing = new AudioClip(POP_PATH, refuse);
        const fetches = new EntityQuery(world, [AudioClipFetchTask]);
        AudioSource.loadClip(world, slow);
        AudioSource.loadClip(world, missing);
        await capturedConsole(async () => {
            world.step();
            await settled();
            world.step();
        });
        expect([missing.problem, fetches.enabledEntityCount()]).toEqual([NOT_AUDIO, 2]);
        AudioSource.unloadClip(world, slow);
        AudioSource.unloadClip(world, missing);
        expect([playedKinds(), fetches.enabledEntityCount()]).toEqual([[], 0]);
        AudioSource.loadClip(world, missing);
        expect(missing.problem).toBe(undefined);
    });
});
