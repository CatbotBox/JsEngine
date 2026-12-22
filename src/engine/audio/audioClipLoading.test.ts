import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import type {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import type {FileSource} from "../platform/platform";
import {AssetFiles} from "../project/assetFiles";
import type {ProjectAssetFile, ProjectAssetFiles} from "../project/assetFiles";
import {AudioClip} from "./audioClip";
import {AudioClipFetchTask} from "./audioClipFetchTask";
import {AUDIO_CHANNEL_NAME} from "./audioCommands";
import {readAudioCommand} from "./audioCommandDecoding";
import {AudioOneShot} from "./audioOneShot";
import {AudioSource} from "./audioSource";
import {AUDIO_SYSTEMS} from "./audioSystems";
import {AudioWhenNotLoaded} from "./audioWhenNotLoaded";

const HUM_PATH = "sounds/hum.wav";
const HUM_BYTES = [7, 8, 9];
const MISSING_PATH = "sounds/missing.wav";
const MASTER = 0;
const FULL = 1;
const MASTER_GAIN = {kind: "setBusGain", bus: MASTER, gain: FULL};
const NOT_FOUND = "HTTP 404";

class LazyFiles implements FileSource {
    public readonly reads: string[] = [];
    private readonly arrived = new Set<string>();

    public constructor(private readonly bytes: Readonly<Record<string, readonly number[]>>) {
    }

    public arrive(path: string): void {
        this.arrived.add(path);
    }

    public readBytes(path: string): Uint8Array {
        this.reads.push(path);
        if (!this.arrived.has(path)) throw new Error(`${path} is lazy and not loaded yet`);
        return new Uint8Array(this.bytes[path]);
    }

    public readText(path: string): string {
        return new TextDecoder().decode(this.readBytes(path));
    }

    public exists(path: string): boolean {
        return this.bytes[path] !== undefined;
    }
}

interface PendingFetch {
    readonly resolve: () => void;
    readonly reject: (error: unknown) => void;
}

class FakeAssetFiles implements ProjectAssetFiles {
    public readonly requested: string[][] = [];
    private readonly pending: PendingFetch[] = [];

    public list(): readonly ProjectAssetFile[] {
        return [];
    }

    public ensureLoaded(paths: readonly string[]): Promise<void> {
        this.requested.push([...paths]);
        return new Promise<void>((resolve, reject) => this.pending.push({resolve, reject}));
    }

    public loadFetchingAsNeeded<T>(load: () => T): Promise<T> {
        return Promise.resolve(load());
    }

    public resolveAll(): void {
        for (const fetch of this.pending.splice(0)) fetch.resolve();
    }

    public rejectAll(error: unknown): void {
        for (const fetch of this.pending.splice(0)) fetch.reject(error);
    }
}

interface LazyAudioWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
    readonly files: LazyFiles;
    readonly assetFiles: FakeAssetFiles;
    readonly hum: AudioClip;
}

function lazyAudioWorld(): LazyAudioWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
    const files = new LazyFiles({[HUM_PATH]: HUM_BYTES}), assetFiles = new FakeAssetFiles();
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    world.resources.insert(new AssetFiles(assetFiles));
    return {world, player, files, assetFiles, hum: AudioClip.fromFile(HUM_PATH, files)};
}

function played(player: MemoryHostCommandPlayer): unknown[] {
    const reader = new HostCommandReader(), commands: unknown[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            commands.push(command.kind === "loadClip" ? {kind: command.kind, clip: command.clip, bytes: [...new Uint8Array(command.bytes)]} : command);
        }
    }
    player.clear();
    return commands;
}

function step({world, player}: LazyAudioWorld): unknown[] {
    world.step();
    return played(player);
}

function play(voice: number, clip: number): object {
    return {kind: "play", voice, clip, bus: MASTER, gain: FULL, pan: 0, rate: 1, loop: false};
}

function humLoaded(clip: number): object {
    return {kind: "loadClip", clip, bytes: HUM_BYTES};
}

function spawn(world: World, name: string, ...components: Component[]): Entity {
    return world.entityManager.createEntity(name, components);
}

function idleSource(clip: AudioClip, whenNotLoaded: AudioWhenNotLoaded): AudioSource {
    return Object.assign(new AudioSource(), {clip, whenNotLoaded, playOnEnable: false});
}

function sourceOf(world: World, entity: Entity): AudioSource {
    return world.entityManager.getComponent<AudioSource>(entity, AudioSource)!;
}

function settled(): Promise<void> {
    return new Promise<void>(done => setTimeout(done, 0));
}

interface ClipFetch {
    readonly entity: Entity;
    readonly name: string | undefined;
    readonly state: string;
}

function clipFetchesIn(world: World): ClipFetch[] {
    const fetches: ClipFetch[] = [];
    new EntityQuery(world, [AudioClipFetchTask]).stream({read: {fetch: AudioClipFetchTask}}, {includeEntity: true}).consume(({entity, fetch}) => {
        fetches.push({entity, name: world.entityManager.nameOf(entity), state: fetch.state});
    });
    return fetches;
}

function stepReportingErrors(audio: LazyAudioWorld): {readonly commands: unknown[], readonly errors: string[]} {
    let commands: unknown[] = [];
    const errors = consoleMessagesDuring("error", () => {
        commands = step(audio);
    });
    return {commands, errors};
}

describe("AudioClip from a file", () => {
    test("reads its bytes on demand and once", () => {
        const files = new LazyFiles({[HUM_PATH]: HUM_BYTES});
        const clip = AudioClip.fromFile(HUM_PATH, files);
        expect(files.reads).toEqual([]);
        expect(clip.bytesIfReadable()).toBeUndefined();
        files.arrive(HUM_PATH);
        expect([...clip.readBytes()]).toEqual(HUM_BYTES);
        expect([...clip.readBytes()]).toEqual(HUM_BYTES);
        expect(files.reads).toEqual([HUM_PATH, HUM_PATH]);
    });

    test("a file that does not exist throws naming its path, and an unreadable one names the clip", () => {
        const files = new LazyFiles({[HUM_PATH]: HUM_BYTES});
        expect(() => AudioClip.fromFile(MISSING_PATH, files)).toThrow(MISSING_PATH);
        expect(() => AudioClip.fromFile(HUM_PATH, files).readBytes()).toThrow(`Audio clip "${HUM_PATH}" could not be read`);
    });
});

describe("AudioSystem with clips that are not loaded yet", () => {
    test("StartWhenReady plays at once, fetches the clip in the background and sends it at the next presentation once it arrives", async () => {
        const audio = lazyAudioWorld();
        const entity = spawn(audio.world, "hum", idleSource(audio.hum, AudioWhenNotLoaded.StartWhenReady));
        expect(step(audio)).toEqual([MASTER_GAIN]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([play(1, 1)]);
        expect(audio.assetFiles.requested).toEqual([[HUM_PATH]]);
        expect(step(audio)).toEqual([]);
        audio.files.arrive(HUM_PATH);
        audio.assetFiles.resolveAll();
        await settled();
        expect(step(audio)).toEqual([humLoaded(1)]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}, play(2, 1)]);
        expect(audio.assetFiles.requested.length).toBe(1);
    });

    test("the fetch is a task on an entity named after the clip, which goes once the clip is sent", async () => {
        const audio = lazyAudioWorld();
        step(audio);
        AudioOneShot.play(audio.world, audio.hum);
        step(audio);
        expect(clipFetchesIn(audio.world).map(({name, state}) => [name, state])).toEqual([[`Audio clip ${HUM_PATH}`, "running"]]);
        audio.files.arrive(HUM_PATH);
        audio.assetFiles.resolveAll();
        await settled();
        expect(step(audio)).toEqual([humLoaded(1)]);
        expect(clipFetchesIn(audio.world)).toEqual([]);
    });

    test("deleting a fetch's entity cancels it, stops the voices waiting on it and drops its late result, and the next play fetches again", async () => {
        const audio = lazyAudioWorld();
        step(audio);
        AudioOneShot.play(audio.world, audio.hum);
        expect(step(audio)).toEqual([play(1, 1)]);
        audio.world.entityManager.destroyEntity(clipFetchesIn(audio.world)[0].entity);
        audio.assetFiles.rejectAll(new Error(NOT_FOUND));
        await settled();
        expect(stepReportingErrors(audio)).toEqual({commands: [{kind: "stop", voice: 1}], errors: []});
        AudioOneShot.play(audio.world, audio.hum);
        expect(step(audio)).toEqual([play(2, 2)]);
        expect(audio.assetFiles.requested).toEqual([[HUM_PATH], [HUM_PATH]]);
    });

    test("Skip plays nothing until the clip arrives, fetching it once, and the next play works", async () => {
        const audio = lazyAudioWorld();
        const entity = spawn(audio.world, "hum", idleSource(audio.hum, AudioWhenNotLoaded.Skip));
        step(audio);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([]);
        expect(audio.assetFiles.requested).toEqual([[HUM_PATH]]);
        audio.files.arrive(HUM_PATH);
        audio.assetFiles.resolveAll();
        await settled();
        expect(step(audio)).toEqual([humLoaded(1)]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([play(1, 1)]);
    });

    test("one-shots wait or skip like sources", async () => {
        const audio = lazyAudioWorld();
        step(audio);
        AudioOneShot.play(audio.world, audio.hum, {whenNotLoaded: AudioWhenNotLoaded.Skip});
        AudioOneShot.play(audio.world, audio.hum);
        spawn(audio.world, "pop", Object.assign(new AudioOneShot(), {clip: audio.hum, whenNotLoaded: AudioWhenNotLoaded.Skip}));
        expect(step(audio)).toEqual([play(1, 1)]);
        expect(audio.assetFiles.requested).toEqual([[HUM_PATH]]);
    });

    test("a failed fetch fails its task, is reported once naming the clip, stops the voices waiting on it, and later plays stay silent", async () => {
        const audio = lazyAudioWorld();
        step(audio);
        AudioOneShot.play(audio.world, audio.hum);
        AudioSource.playClip(audio.world, audio.hum);
        expect(step(audio)).toEqual([play(1, 1), play(2, 1)]);
        audio.assetFiles.rejectAll(new Error(NOT_FOUND));
        await settled();
        const {commands, errors} = stepReportingErrors(audio);
        expect(errors.length).toBe(1);
        expect(errors[0].includes(HUM_PATH) && errors[0].includes(NOT_FOUND)).toBe(true);
        expect(commands).toEqual([{kind: "stop", voice: 1}, {kind: "stop", voice: 2}]);
        expect(clipFetchesIn(audio.world).map(({state}) => state)).toEqual(["failed"]);
        AudioOneShot.play(audio.world, audio.hum);
        AudioSource.playClip(audio.world, audio.hum);
        expect(step(audio)).toEqual([]);
        expect(audio.assetFiles.requested.length).toBe(1);
    });

    test("a clip that arrives after the audio systems are gone records nothing", async () => {
        const audio = lazyAudioWorld();
        step(audio);
        AudioOneShot.play(audio.world, audio.hum);
        step(audio);
        audio.world.stop();
        played(audio.player);
        audio.files.arrive(HUM_PATH);
        audio.assetFiles.resolveAll();
        await settled();
        audio.world.resources.getOrCreate(HostCommands).playBack();
        expect(played(audio.player)).toEqual([]);
    });

    test("without AssetFiles an unreadable clip throws naming it", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, AUDIO_SYSTEMS);
        const clip = AudioClip.fromFile(HUM_PATH, new LazyFiles({[HUM_PATH]: HUM_BYTES}));
        expect(() => AudioOneShot.play(world, clip)).toThrow(`Audio clip "${HUM_PATH}"`);
    });
});
