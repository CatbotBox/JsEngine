import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {MemoryHostCommandPlayer} from "../../../engine/testing/memoryHostCommandPlayer";
import {createSystems, System} from "../../../engine/core";
import type {SystemCtor} from "../../../engine/core";
import {AUDIO_CHANNEL_NAME, AUDIO_SYSTEMS, AudioClip, AudioSource, AudioSystem, readAudioCommand} from "../../../engine/audio";
import type {AudioCommand} from "../../../engine/audio";
import {HostCommandReader, HostCommands} from "../../../engine/hostCommands";
import {ask, disposeEditorWorlds, editorWorld} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const CLIP_PATH = "sounds/song.wav";
const CLIP_BYTES = new Uint8Array([1, 2]);
const MASTER_BUS = 0;
const FULL_GAIN = 1;
const CENTRE_PAN = 0;
const NORMAL_RATE = 1;
const FIRST_CLIP = 1;

class ProjectScriptSystem extends System {
    public onUpdate(): void {
    }
}

const PROJECT_SYSTEMS: readonly SystemCtor<System>[] = [ProjectScriptSystem];
const SHARED_SYSTEMS: readonly SystemCtor<System>[] = [...AUDIO_SYSTEMS, ...PROJECT_SYSTEMS];
const NOTHING_RECREATED: readonly SystemCtor<System>[] = [];

interface AudioEditor {
    readonly harnessed: Harnessed;
    readonly player: MemoryHostCommandPlayer;
}

afterEach(disposeEditorWorlds);

function audioEditor(systemsRecreatedOnStop: readonly SystemCtor<System>[] = NOTHING_RECREATED): AudioEditor {
    const player = new MemoryHostCommandPlayer();
    const harnessed = editorWorld(world => {
        createSystems(world, SHARED_SYSTEMS);
        world.resources.getOrCreate(HostCommands).player = player;
        world.entityManager.createEntity("music", [Object.assign(new AudioSource(), {clip: new AudioClip(CLIP_PATH, CLIP_BYTES), loop: true})]);
    }, {gameplaySystems: SHARED_SYSTEMS, systemsRecreatedOnStop, files: {[CLIP_PATH]: CLIP_BYTES}, drivenFrames: false});
    return {harnessed, player};
}

function runOneFrame(harnessed: Harnessed): void {
    harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function playedCommands(player: MemoryHostCommandPlayer): AudioCommand[] {
    const reader = new HostCommandReader(), commands: AudioCommand[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) if (reader.channel === AUDIO_CHANNEL_NAME) commands.push(readAudioCommand(reader));
    }
    player.clear();
    return commands;
}

function kindsOf(commands: readonly AudioCommand[]): string[] {
    return commands.map(command => command.kind === "play" ? `play ${command.voice}` : command.kind);
}

function playedKinds(player: MemoryHostCommandPlayer): string[] {
    return kindsOf(playedCommands(player));
}

function loopingPlay(voice: number): AudioCommand {
    return {kind: "play", voice, clip: FIRST_CLIP, bus: MASTER_BUS, gain: FULL_GAIN, pan: CENTRE_PAN, rate: NORMAL_RATE, loop: true};
}

function playsOf(commands: readonly AudioCommand[]): AudioCommand[] {
    return commands.filter(command => command.kind === "play");
}

describe("the editor's play sessions and audio", () => {
    test("edit mode is silent, Pause suspends, and Play after Stop stops the old voices and replays a playOnEnable source with a new voice", async () => {
        const {harnessed, player} = audioEditor();
        runOneFrame(harnessed);
        expect(playedKinds(player)).toEqual(["suspend"]);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        const firstPlay = playedCommands(player);
        expect(kindsOf(firstPlay)).toEqual(["resume", "setBusGain", "loadClip", "play 1"]);
        expect(playsOf(firstPlay)).toEqual([loopingPlay(1)]);
        await ask(harnessed, {op: "setMode", mode: "paused"});
        runOneFrame(harnessed);
        expect(playedKinds(player)).toEqual(["suspend"]);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        expect(playedKinds(player)).toEqual(["resume"]);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        runOneFrame(harnessed);
        expect(playedKinds(player)).toEqual(["suspend"]);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        const replay = playedCommands(player);
        expect(kindsOf(replay)).toEqual(["stopAll", "resume", "play 2"]);
        expect(playsOf(replay)).toEqual([loopingPlay(2)]);
    });

    test("Stop recreates the project's own systems while the engine's AudioSystem keeps its instance, its loaded clip and its voice numbering", async () => {
        const {harnessed, player} = audioEditor(PROJECT_SYSTEMS);
        const {world} = harnessed;
        const audio = world.tryGetSystem(AudioSystem);
        const script = world.tryGetSystem(ProjectScriptSystem);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        expect(playsOf(playedCommands(player))).toEqual([loopingPlay(1)]);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        runOneFrame(harnessed);
        playedKinds(player);

        expect(world.tryGetSystem(AudioSystem)).toBe(audio);
        expect(world.tryGetSystem(ProjectScriptSystem)).not.toBe(script);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        const replay = playedCommands(player);
        expect(kindsOf(replay)).toEqual(["stopAll", "resume", "play 2"]);
        expect(playsOf(replay)).toEqual([loopingPlay(2)]);
    });

    test("a Step from edit mode after a Stop restarts the session and plays back the step's commands", async () => {
        const {harnessed, player} = audioEditor();
        await ask(harnessed, {op: "setMode", mode: "play"});
        runOneFrame(harnessed);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        playedKinds(player);
        await ask(harnessed, {op: "step"});
        expect(playedKinds(player)).toEqual(["stopAll", "resume", "play 2", "suspend"]);
    });
});
