import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import type {Component} from "../core/component";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {PlaySessions} from "../core/playSessions";
import {System} from "../core/system";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {HostCommands} from "../hostCommands/hostCommands";
import {Vec3, Vec4} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {AudioClip} from "./audioClip";
import {AUDIO_CHANNEL_NAME} from "./audioCommands";
import {readAudioCommand} from "./audioCommandDecoding";
import {AudioListener} from "./audioListener";
import {AudioBus, AudioMixer} from "./audioMixer";
import {AudioOneShot} from "./audioOneShot";
import {AudioSource} from "./audioSource";
import {AudioSystem} from "./audioSystem";
import {AUDIO_SYSTEMS} from "./audioSystems";

const DIGITS = 6;
const MASTER = 0;
const FULL = 1;
const MIN_DISTANCE_UNITS = 1;
const MAX_DISTANCE_UNITS = 11;
const IDENTITY_ROTATION = Vec4.alloc(0, 0, 0, 1);
const UNIT_SCALE = Vec3.alloc(1, 1, 1);
const MASTER_GAIN = {kind: "setBusGain", bus: MASTER, gain: FULL};

interface AudioWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
}

const GAMEPLAY_RUNS = true;
const GAMEPLAY_GATED = false;

function newAudioWorld(): AudioWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    return {world, player};
}

function clipOf(path: string, ...bytes: number[]): AudioClip {
    return new AudioClip(path, new Uint8Array(bytes));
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

function step({world, player}: AudioWorld): unknown[] {
    world.step();
    return played(player);
}

function source(fields: Partial<Pick<AudioSource, "clip" | "volume" | "pitch" | "loop" | "playOnEnable" | "bus" | "spatial" | "minDistanceUnits" | "maxDistanceUnits">>): AudioSource {
    return Object.assign(new AudioSource(), fields);
}

function spawn(world: World, name: string, ...components: Component[]): Entity {
    return world.entityManager.createEntity(name, components);
}

function placedAt(x: number, y: number, z: number): LocalToWorld {
    const transform = new LocalToWorld();
    transform.setTRS(Vec3.alloc(x, y, z), IDENTITY_ROTATION, UNIT_SCALE);
    return transform;
}

function moveTo(world: World, entity: Entity, x: number, y: number, z: number): void {
    world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.setTRS(Vec3.alloc(x, y, z), IDENTITY_ROTATION, UNIT_SCALE);
}

function sourceOf(world: World, entity: Entity): AudioSource {
    return world.entityManager.getComponent<AudioSource>(entity, AudioSource)!;
}

function play(voice: number, clip: number, overrides: object = {}): object {
    return {kind: "play", voice, clip, bus: MASTER, gain: FULL, pan: 0, rate: 1, loop: false, ...overrides};
}

function update(voice: number, overrides: object = {}): object {
    return {kind: "update", voice, bus: MASTER, gain: FULL, pan: 0, rate: 1, loop: false, ...overrides};
}

function setGameplayRunning(world: World, running: boolean): void {
    world.getOrCreateSystem(AudioSystem).enabled = running;
    world.getOrCreateSystem(HostCommandPlaybackGroup).enabled = running;
}

function spatialSource(clip: AudioClip): AudioSource {
    return source({clip, spatial: true, minDistanceUnits: MIN_DISTANCE_UNITS, maxDistanceUnits: MAX_DISTANCE_UNITS});
}

describe("AudioSystem sources", () => {
    test("playOnEnable plays each source once, loading a clip once before its first play", () => {
        const audio = newAudioWorld(), drum = clipOf("drum.wav", 1, 2), bell = clipOf("bell.wav", 3);
        spawn(audio.world, "a", source({clip: drum}));
        spawn(audio.world, "b", source({clip: drum}));
        spawn(audio.world, "c", source({clip: bell}));
        spawn(audio.world, "silent", source({clip: drum, playOnEnable: false}));
        spawn(audio.world, "empty", source({}));
        expect(step(audio)).toEqual([
            MASTER_GAIN,
            {kind: "loadClip", clip: 1, bytes: [1, 2]},
            play(1, 1),
            play(2, 1),
            {kind: "loadClip", clip: 2, bytes: [3]},
            play(3, 2),
        ]);
    });

    test("a second step with nothing changed records nothing", () => {
        const audio = newAudioWorld(), clip = clipOf("a.wav", 1);
        spawn(audio.world, "listener", new AudioListener(), placedAt(0, 0, 0));
        spawn(audio.world, "near", spatialSource(clip), placedAt(3, 0, 0));
        spawn(audio.world, "flat", source({clip, loop: true}));
        step(audio);
        expect([step(audio), audio.player.batchCount]).toEqual([[], 0]);
    });

    test("play() restarts with a new voice, stop() stops it, and a play() without a clip is ignored", () => {
        const audio = newAudioWorld(), clip = clipOf("a.wav", 1);
        const entity = spawn(audio.world, "jingle", source({clip, playOnEnable: false}));
        expect(step(audio)).toEqual([MASTER_GAIN]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([{kind: "loadClip", clip: 1, bytes: [1]}, play(1, 1)]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}, play(2, 1)]);
        sourceOf(audio.world, entity).stop();
        expect(step(audio)).toEqual([{kind: "stop", voice: 2}]);
        sourceOf(audio.world, entity).stop();
        expect(step(audio)).toEqual([]);
        const handle = sourceOf(audio.world, entity);
        handle.clip = undefined;
        handle.play();
        expect(step(audio)).toEqual([]);
    });

    test("a looping source plays with loop set", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "music", source({clip: clipOf("song.ogg", 9), loop: true}));
        expect(step(audio)[2]).toEqual(play(1, 1, {loop: true}));
    });

    test("volume, pitch and loop changes send an update", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "engine", source({clip: clipOf("hum.wav", 1)}));
        step(audio);
        sourceOf(audio.world, entity).volume = 0.5;
        expect(step(audio)).toEqual([update(1, {gain: 0.5})]);
        sourceOf(audio.world, entity).pitch = 2;
        expect(step(audio)).toEqual([update(1, {gain: 0.5, rate: 2})]);
        sourceOf(audio.world, entity).loop = true;
        expect(step(audio)).toEqual([update(1, {gain: 0.5, rate: 2, loop: true})]);
        sourceOf(audio.world, entity).volume = 0.5;
        expect(step(audio)).toEqual([]);
    });

    test("a destroyed source stops its voice", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1)}));
        step(audio);
        audio.world.entityManager.destroyEntity(entity);
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}]);
    });

    test("a disabled source stops, and plays again with a new voice when enabled", () => {
        const audio = newAudioWorld(), em = audio.world.entityManager;
        const entity = spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1)}));
        step(audio);
        em.setEnabledState(entity, false);
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}]);
        expect(step(audio)).toEqual([]);
        em.setEnabledState(entity, true);
        expect(step(audio)).toEqual([play(2, 1)]);
    });

    test("removing AudioSource stops its voice", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1)}), placedAt(0, 0, 0));
        step(audio);
        audio.world.entityManager.removeComponent(entity, AudioSource);
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}]);
    });

    test("changing the clip of a playing source stops it", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1)}));
        step(audio);
        sourceOf(audio.world, entity).clip = clipOf("b.wav", 2);
        expect(step(audio)).toEqual([{kind: "stop", voice: 1}]);
        sourceOf(audio.world, entity).play();
        expect(step(audio)).toEqual([{kind: "loadClip", clip: 2, bytes: [2]}, play(2, 2)]);
    });
});

describe("AudioSystem mixer", () => {
    test("master and bus volume and mute changes send bus gains, and sources play on their bus", () => {
        const audio = newAudioWorld(), mixer = new AudioMixer(), music = Object.assign(new AudioBus(), {name: "music", volume: 0.8});
        mixer.buses.push(music);
        audio.world.resources.insert(mixer);
        spawn(audio.world, "song", source({clip: clipOf("a.ogg", 1), bus: "music"}));
        expect(step(audio)).toEqual([
            MASTER_GAIN,
            {kind: "setBusGain", bus: 1, gain: 0.8},
            {kind: "loadClip", clip: 1, bytes: [1]},
            play(1, 1, {bus: 1}),
        ]);
        mixer.volume = 0.5;
        expect(step(audio)).toEqual([{kind: "setBusGain", bus: MASTER, gain: 0.5}]);
        mixer.muted = true;
        music.muted = true;
        expect(step(audio)).toEqual([{kind: "setBusGain", bus: MASTER, gain: 0}, {kind: "setBusGain", bus: 1, gain: 0}]);
        mixer.muted = false;
        music.muted = false;
        music.volume = 0.25;
        expect(step(audio)).toEqual([{kind: "setBusGain", bus: MASTER, gain: 0.5}, {kind: "setBusGain", bus: 1, gain: 0.25}]);
    });

    test("a bus the mixer does not define throws naming the entity and the bus", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1), bus: "sfx"}));
        expect(() => audio.world.step()).toThrow(`AudioSource on "drum"`);
        const other = newAudioWorld();
        spawn(other.world, "drum", source({clip: clipOf("a.wav", 1), bus: "sfx"}));
        expect(() => other.world.step()).toThrow(`"sfx"`);
    });
});

class OneShotOnFirstTick extends System {
    public clip = clipOf("pop.wav", 5);
    private played = false;

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        if (this.played) return;
        this.played = true;
        AudioOneShot.play(this.world, this.clip, {volume: 0.5, pitch: 2});
    }
}

describe("AudioOneShot", () => {
    test("an AudioOneShot entity plays once and loses the component at the next command buffer playback", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "pop", Object.assign(new AudioOneShot(), {clip: clipOf("pop.wav", 5), volume: 0.5}));
        expect(step(audio)).toEqual([MASTER_GAIN, {kind: "loadClip", clip: 1, bytes: [5]}, play(1, 1, {gain: 0.5})]);
        expect(audio.world.entityManager.hasComponent(entity, AudioOneShot)).toBe(false);
        expect(step(audio)).toEqual([]);
    });

    test("AudioOneShot.play goes out in the same step's batch", () => {
        const audio = newAudioWorld();
        audio.world.getOrCreateSystem(OneShotOnFirstTick);
        expect(step(audio)).toEqual([{kind: "loadClip", clip: 1, bytes: [5]}, play(1, 1, {gain: 0.5, rate: 2}), MASTER_GAIN]);
        expect(step(audio)).toEqual([]);
    });

    test("AudioOneShot.play with a position is spatial", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "listener", new AudioListener(), placedAt(0, 0, 0));
        step(audio);
        AudioOneShot.play(audio.world, clipOf("pop.wav", 5), {position: Vec3.alloc(-6, 0, 0), minDistanceUnits: MIN_DISTANCE_UNITS, maxDistanceUnits: MAX_DISTANCE_UNITS});
        expect(step(audio)).toEqual([{kind: "loadClip", clip: 1, bytes: [5]}, play(1, 1, {gain: 0.5, pan: -1})]);
    });

    test("AudioOneShot.play throws naming AUDIO_SYSTEMS without AudioSystem", () => {
        const world = new World({platform: new MemoryPlatform()});
        expect(() => AudioOneShot.play(world, clipOf("pop.wav", 5))).toThrow("AUDIO_SYSTEMS");
    });
});

describe("AudioSystem spatial voices", () => {
    test("a moving spatial source sends the gain and pan of its new place", () => {
        const audio = newAudioWorld(), clip = clipOf("a.wav", 1);
        spawn(audio.world, "listener", new AudioListener(), placedAt(0, 0, 0));
        const entity = spawn(audio.world, "bee", spatialSource(clip), placedAt(6, 0, 0));
        expect(step(audio).slice(2)).toEqual([play(1, 1, {gain: 0.5, pan: 1})]);
        moveTo(audio.world, entity, 0, 3, 0);
        const [moved] = step(audio) as {gain: number; pan: number}[];
        expect([moved.gain, moved.pan]).toEqual([0.8, 0]);
        moveTo(audio.world, entity, 0, 0, 20);
        expect(step(audio)).toEqual([update(1, {gain: 0, pan: 0})]);
    });

    test("a moving listener updates the spatial voices", () => {
        const audio = newAudioWorld(), clip = clipOf("a.wav", 1);
        const listener = spawn(audio.world, "listener", new AudioListener(), placedAt(0, 0, 0));
        spawn(audio.world, "bee", spatialSource(clip), placedAt(6, 0, 0));
        spawn(audio.world, "radio", source({clip}), placedAt(6, 0, 0));
        step(audio);
        moveTo(audio.world, listener, 8, 0, 0);
        const [moved, ...rest] = step(audio) as {kind: string; voice: number; gain: number; pan: number}[];
        expect([moved.kind, moved.voice, moved.gain, moved.pan, rest.length]).toEqual(["update", 1, 0.9, -1, 0]);
    });

    test("ignoreZ leaves z out of the distance and the pan", () => {
        const audio = newAudioWorld(), clip = clipOf("a.wav", 1);
        const listener = spawn(audio.world, "listener", new AudioListener(), placedAt(0, 0, 0));
        spawn(audio.world, "bee", spatialSource(clip), placedAt(0, 0, 8));
        const first = step(audio)[2] as {gain: number};
        expect(first.gain).toBeCloseTo(0.3, DIGITS);
        audio.world.entityManager.getComponent<AudioListener>(listener, AudioListener)!.ignoreZ = true;
        expect(step(audio)).toEqual([update(1, {gain: FULL, pan: 0})]);
    });

    test("without a listener a spatial source plays flat", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "bee", source({clip: clipOf("a.wav", 1), spatial: true, volume: 0.5}), placedAt(100, 0, 0));
        expect(step(audio)[2]).toEqual(play(1, 1, {gain: 0.5}));
    });

    test("a spatial source without LocalToWorld throws naming the entity", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "ghost", source({clip: clipOf("a.wav", 1), spatial: true}));
        expect(() => audio.world.step()).toThrow(`AudioSource on "ghost"`);
    });

    test("two enabled listeners throw naming both", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "left ear", new AudioListener(), placedAt(0, 0, 0));
        spawn(audio.world, "right ear", new AudioListener(), placedAt(0, 0, 0));
        expect(() => audio.world.step()).toThrow(`"left ear"`);
        const other = newAudioWorld();
        spawn(other.world, "left ear", new AudioListener(), placedAt(0, 0, 0));
        spawn(other.world, "right ear", new AudioListener(), placedAt(0, 0, 0));
        expect(() => other.world.step()).toThrow(`"right ear"`);
    });
});

describe("AudioSystem lifecycle", () => {
    test("disabling AudioSystem plays back a suspend at once, and enabling it resumes", () => {
        const audio = newAudioWorld(), system = audio.world.getOrCreateSystem(AudioSystem);
        step(audio);
        system.enabled = false;
        expect([audio.player.batchCount, played(audio.player)]).toEqual([1, [{kind: "suspend"}]]);
        system.enabled = true;
        expect(step(audio)).toEqual([{kind: "resume"}]);
    });

    test("stopping the world plays back STOP_ALL", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "drum", source({clip: clipOf("a.wav", 1), loop: true}));
        step(audio);
        audio.world.stop();
        expect(played(audio.player)).toEqual([{kind: "suspend"}, {kind: "stopAll"}]);
    });

    test("AUDIO_SYSTEMS brings the host command playback group", () => {
        const audio = newAudioWorld();
        expect(audio.world.tryGetSystem(HostCommandPlaybackGroup)).toBeDefined();
    });
});

describe("AudioSystem play sessions", () => {
    test("pausing suspends at once, and resuming continues the same voices", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "music", source({clip: clipOf("song.ogg", 9), loop: true}));
        step(audio);
        setGameplayRunning(audio.world, GAMEPLAY_GATED);
        expect(played(audio.player)).toEqual([{kind: "suspend"}]);
        setGameplayRunning(audio.world, GAMEPLAY_RUNS);
        expect(step(audio)).toEqual([{kind: "resume"}]);
        sourceOf(audio.world, entity).volume = 0.5;
        expect(step(audio)).toEqual([update(1, {gain: 0.5, loop: true})]);
    });

    test("a play session that ended while paused stops the old voices and replays playOnEnable sources with new voices, keeping loaded clips", () => {
        const audio = newAudioWorld(), clip = clipOf("song.ogg", 9);
        spawn(audio.world, "music", source({clip, loop: true}));
        const jingle = spawn(audio.world, "jingle", source({clip, playOnEnable: false}));
        step(audio);
        sourceOf(audio.world, jingle).play();
        expect(step(audio)).toEqual([play(2, 1)]);
        setGameplayRunning(audio.world, GAMEPLAY_GATED);
        played(audio.player);
        audio.world.resources.getOrCreate(PlaySessions).end();
        setGameplayRunning(audio.world, GAMEPLAY_RUNS);
        expect(step(audio)).toEqual([{kind: "stopAll"}, {kind: "resume"}, play(3, 1, {loop: true})]);
        expect(step(audio)).toEqual([]);
    });

    test("a play session that ends while AudioSystem runs restarts on the next update", () => {
        const audio = newAudioWorld();
        spawn(audio.world, "music", source({clip: clipOf("song.ogg", 9), loop: true}));
        step(audio);
        audio.world.resources.getOrCreate(PlaySessions).end();
        expect(step(audio)).toEqual([{kind: "stopAll"}, {kind: "resume"}, play(2, 1, {loop: true})]);
    });

    test("sessions that ended before AudioSystem was created do not restart it", () => {
        const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
        world.resources.getOrCreate(PlaySessions).end();
        createSystems(world, AUDIO_SYSTEMS);
        world.resources.getOrCreate(HostCommands).player = player;
        spawn(world, "music", source({clip: clipOf("song.ogg", 9), loop: true}));
        expect(step({world, player})).toEqual([MASTER_GAIN, {kind: "loadClip", clip: 1, bytes: [9]}, play(1, 1, {loop: true})]);
    });

    test("a step taken while paused plays back its commands when gameplay is gated again", () => {
        const audio = newAudioWorld();
        const entity = spawn(audio.world, "jingle", source({clip: clipOf("a.wav", 1), playOnEnable: false}));
        step(audio);
        setGameplayRunning(audio.world, GAMEPLAY_GATED);
        played(audio.player);
        sourceOf(audio.world, entity).play();
        setGameplayRunning(audio.world, GAMEPLAY_RUNS);
        audio.world.step();
        setGameplayRunning(audio.world, GAMEPLAY_GATED);
        expect(played(audio.player)).toEqual([{kind: "resume"}, {kind: "loadClip", clip: 1, bytes: [1]}, play(1, 1), {kind: "suspend"}]);
    });
});
