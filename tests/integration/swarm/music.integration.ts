import {readFileSync} from "fs";
import {join} from "path";
import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {HostCommandReader, HostCommands} from "../../../src/engine/hostCommands";
import {AUDIO_CHANNEL_NAME, AudioMixer, readAudioCommand} from "../../../src/engine/audio";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import type {SaveDataStore} from "../../../src/engine/saveData";
import {UiFocus} from "../../../src/engine/ui";
import {Parent} from "../../../src/engine/translation";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {seededSwarmFiles} from "../../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {Boss} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmSetting, SwarmSettingValue} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/config";
import {SETTINGS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {MUSIC_BUS} from "../../../demo/swarm/scripts/audio/music";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const SETTLE_FRAMES = 3;
const MAX_WAIT_FRAMES = 600;
const EXTRA_FRAMES = 2;
const SAFE_LIVES = 99;
const SILENT = 0;
const FULL_VOLUME = 1;
const ONE_PLAY = 1;
const TWO_PLAYS = 2;
const HALF = 0.5;
const GAIN_TOLERANCE = 1e-9;
const MUSIC_VOLUME_FIELD = "music.volume";
const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "swarm", "sounds");
const MUSIC_FILES = ["musicTitle.wav", "musicGameplay.wav", "musicBoss.wav"] as const;
const UNMATCHED_CLIP = "unmatched";

type MusicFile = typeof MUSIC_FILES[number];

interface MusicPlay {
    readonly voice: number;
    readonly clip: number;
    readonly bus: number;
    readonly loop: boolean;
    readonly gain: number;
}

interface BusGain {
    readonly bus: number;
    readonly gain: number;
}

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = () => undefined;
recorder.log = () => undefined;
consoleOverride.removeConsoleEventListener(originalConsole);
consoleOverride.addConsoleEventListener(recorder);

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

function closeTo(value: number, expected: number): boolean {
    return Math.abs(value - expected) < GAIN_TOLERANCE;
}

class MusicLog {
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly fileBytes = new Map<MusicFile, Uint8Array>(MUSIC_FILES.map(file => [file, new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)))]));
    private readonly clipFiles = new Map<number, MusicFile | typeof UNMATCHED_CLIP>();
    private readonly plays: MusicPlay[] = [];
    private readonly voiceGains = new Map<number, number[]>();
    private readonly stoppedVoices = new Set<number>();
    public readonly busGains: BusGain[] = [];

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
                else if (command.kind === "play") {
                    this.plays.push({voice: command.voice, clip: command.clip, bus: command.bus, loop: command.loop, gain: command.gain});
                    this.voiceGains.set(command.voice, [command.gain]);
                } else if (command.kind === "setVoiceGain") this.voiceGains.get(command.voice)?.push(command.gain);
                else if (command.kind === "stop") this.stoppedVoices.add(command.voice);
                else if (command.kind === "setBusGain") this.busGains.push({bus: command.bus, gain: command.gain});
            }
        }
        this.player.batches.length = 0;
    }

    public playsOf(file: MusicFile): MusicPlay[] {
        return this.plays.filter(play => this.clipFiles.get(play.clip) === file);
    }

    public musicPlays(): MusicPlay[] {
        return this.plays.filter(play => this.clipFiles.get(play.clip) !== UNMATCHED_CLIP && this.clipFiles.has(play.clip));
    }

    public gainOf(voice: number): number {
        const gains = this.voiceGains.get(voice);
        return gains === undefined ? Number.NaN : gains[gains.length - 1];
    }

    public gainsOf(voice: number): readonly number[] {
        return this.voiceGains.get(voice) ?? [];
    }

    public isStopped(voice: number): boolean {
        return this.stoppedVoices.has(voice);
    }

    private fileOf(bytes: Uint8Array): MusicFile | typeof UNMATCHED_CLIP {
        for (const [file, expected] of this.fileBytes) if (sameBytes(bytes, expected)) return file;
        return UNMATCHED_CLIP;
    }
}

function rising(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain >= gains[index - 1]);
}

function falling(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain <= gains[index - 1]);
}

function fadedOut(gains: readonly number[], fadeMs: number): boolean {
    return falling(gains.slice(gains.indexOf(Math.max(...gains)))) && gains[gains.length - 1] <= FRAME_MS / fadeMs + GAIN_TOLERANCE;
}

class MusicRun {
    public readonly log = new MusicLog();
    private readonly input: Input;

    public constructor(public readonly world: DebugWorld) {
        this.input = world.resources.getOrCreate(Input);
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get config(): SwarmConfig {
        return this.world.resources.get(SwarmConfig);
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.log.drain();
        }
    }

    public stepMs(ms: number): void {
        this.step(Math.ceil(ms / FRAME_MS) + EXTRA_FRAMES);
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        this.step(SETTLE_FRAMES);
    }

    public runUntil(done: () => boolean): boolean {
        for (let frame = 0; frame < MAX_WAIT_FRAMES && !done(); frame++) {
            this.state.lives = SAFE_LIVES;
            this.step();
        }
        return done();
    }

    public async settle(): Promise<void> {
        await pendingWorkSettled();
        this.step(SETTLE_FRAMES);
        await pendingWorkSettled();
        this.log.drain();
    }

    public liveBossCount(): number {
        let count = 0;
        const query = new EntityQuery(this.world, [Boss, Enemy]);
        query.stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
            if (enemy.hitPoints > 0) count++;
        });
        query.dispose();
        return count;
    }

    public destroyEnemies(): void {
        const buffer = commandBufferOf(this.world);
        const enemies = new EntityQuery(this.world, [Enemy]);
        enemies.stream({read: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
        enemies.dispose();
        const shots = new EntityQuery(this.world, [EnemyShot]);
        shots.stream({read: {shot: EnemyShot}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
        shots.dispose();
        this.step();
    }

    public settingValue(field: string): Entity | undefined {
        let found: Entity | undefined;
        const query = new EntityQuery(this.world, [SwarmSettingValue, Parent]);
        query.stream({read: {parent: Parent}}, {includeEntity: true}).forEach(({entity, parent}) => {
            if (this.world.entityManager.getComponent<SwarmSetting>(parent.entity, SwarmSetting)?.field === field) found = entity;
        });
        query.dispose();
        return found;
    }

    public musicBusVolume(): number | undefined {
        return this.world.resources.get(AudioMixer).buses.find(bus => bus.name === MUSIC_BUS)?.volume;
    }
}

async function startSwarm(store: SaveDataStore): Promise<MusicRun> {
    const world = new App({platform: new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)})}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), SWARM_PROJECT);
    return new MusicRun(world);
}

async function checkTitleMusic(run: MusicRun): Promise<MusicPlay | undefined> {
    run.step(SETTLE_FRAMES);
    await run.settle();
    run.log.install(run.world);
    run.step();
    await run.settle();
    const titles = run.log.playsOf("musicTitle.wav");
    const title = titles[0];
    expect(titles.length === ONE_PLAY && title.loop && title.gain === SILENT && run.log.musicPlays().length === ONE_PLAY,
        `the title plays no music until an audio host is there, then starts one looping title track from silence (${run.log.musicPlays().length} music plays)`);
    if (title === undefined) return undefined;
    run.stepMs(run.config.music.crossfadeMs);
    expect(closeTo(run.log.gainOf(title.voice), FULL_VOLUME) && rising(run.log.gainsOf(title.voice)),
        `the title track fades in to full volume within ${run.config.music.crossfadeMs} ms (${run.log.gainOf(title.voice)})`);
    return title;
}

async function checkGameplayMusic(run: MusicRun, title: MusicPlay): Promise<MusicPlay | undefined> {
    run.tap(Key.Enter);
    await run.settle();
    run.runUntil(() => run.state.phase === SwarmPhase.Playing);
    await run.settle();
    const gameplay = run.log.playsOf("musicGameplay.wav")[0];
    expect(run.state.phase === SwarmPhase.Playing && gameplay !== undefined && gameplay.loop && gameplay.bus === title.bus && !run.log.isStopped(title.voice),
        "starting a game starts the looping gameplay track on the music bus while the title track is still fading out");
    if (gameplay === undefined) return undefined;
    run.stepMs(run.config.music.crossfadeMs);
    expect(run.log.isStopped(title.voice) && fadedOut(run.log.gainsOf(title.voice), run.config.music.crossfadeMs), "the title track fades out to silence and stops");
    expect(closeTo(run.log.gainOf(gameplay.voice), FULL_VOLUME) && rising(run.log.gainsOf(gameplay.voice)), `the gameplay track fades in to full volume (${run.log.gainOf(gameplay.voice)})`);
    return gameplay;
}

function checkPauseDucking(run: MusicRun, gameplay: MusicPlay): void {
    const music = run.config.music;
    run.tap(Key.Escape);
    run.stepMs(music.pauseDuckMs);
    expect(run.state.paused && closeTo(run.log.gainOf(gameplay.voice), music.pausedVolume) && !run.log.isStopped(gameplay.voice),
        `pausing ducks the gameplay track to ${music.pausedVolume} (${run.log.gainOf(gameplay.voice)})`);
    run.tap(Key.Escape);
    run.stepMs(music.pauseDuckMs);
    expect(!run.state.paused && closeTo(run.log.gainOf(gameplay.voice), FULL_VOLUME), `resuming brings the gameplay track back to full volume (${run.log.gainOf(gameplay.voice)})`);
}

async function checkBossMusic(run: MusicRun, gameplay: MusicPlay): Promise<void> {
    run.state.wave = run.config.bosses.everyWaves;
    const arrived = run.runUntil(() => run.liveBossCount() > 0);
    await run.settle();
    const boss = run.log.playsOf("musicBoss.wav")[0];
    expect(arrived && boss !== undefined && boss.loop && boss.bus === gameplay.bus, "a boss arriving starts the looping boss track");
    if (boss === undefined) return;
    run.stepMs(run.config.music.crossfadeMs);
    expect(run.log.isStopped(gameplay.voice) && closeTo(run.log.gainOf(boss.voice), FULL_VOLUME), "the gameplay track crossfades into the boss track");
    run.destroyEnemies();
    run.stepMs(run.config.music.crossfadeMs);
    const gameplays = run.log.playsOf("musicGameplay.wav");
    const back = gameplays[gameplays.length - 1];
    expect(run.liveBossCount() === 0 && gameplays.length === TWO_PLAYS && run.log.isStopped(boss.voice) && closeTo(run.log.gainOf(back.voice), FULL_VOLUME),
        `once the boss is gone the boss track crossfades back into the gameplay track (${gameplays.length} gameplay plays)`);
}

function checkGameOverFade(run: MusicRun): void {
    const music = run.config.music, gameplays = run.log.playsOf("musicGameplay.wav"), gameplay = gameplays[gameplays.length - 1];
    run.state.phase = SwarmPhase.GameOver;
    run.stepMs(music.gameOverFadeMs * HALF);
    const halfway = run.log.gainOf(gameplay.voice);
    expect(halfway > SILENT && halfway < FULL_VOLUME && !run.log.isStopped(gameplay.voice), `game over fades the music out over ${music.gameOverFadeMs} ms (${halfway} halfway)`);
    run.stepMs(music.gameOverFadeMs * HALF);
    expect(run.log.isStopped(gameplay.voice) && fadedOut(run.log.gainsOf(gameplay.voice), music.gameOverFadeMs), "the faded music stops at game over");
    const playsBefore = run.log.musicPlays().length;
    run.step(SETTLE_FRAMES);
    expect(run.log.musicPlays().length === playsBefore, "the game over screen stays silent");
}

async function checkMusicVolume(run: MusicRun, store: MemorySaveDataStore, title: MusicPlay): Promise<void> {
    const music = run.config.music, before = music.volume;
    run.tap(Key.O);
    const slider = run.settingValue(MUSIC_VOLUME_FIELD);
    if (slider === undefined) {
        expect(false, "the settings menu has a music volume slider");
        return;
    }
    run.world.resources.get(UiFocus).focus(slider);
    run.step();
    run.tap(Key.Left);
    run.tap(Key.O);
    const lowered = music.volume, sent = run.log.busGains.filter(gain => gain.bus === title.bus);
    expect(lowered < before && run.musicBusVolume() === lowered && sent.length > 0 && closeTo(sent[sent.length - 1].gain, lowered),
        `the music volume slider lowers the music bus (${before} -> ${lowered}, bus gain ${sent[sent.length - 1]?.gain})`);
    await run.world.resources.get(SaveData).flush();
    expect(run.world.resources.get(SaveData).load(SETTINGS_DOCUMENT).get(MUSIC_VOLUME_FIELD) === lowered, "the music volume is saved with the other settings");
    run.world.stop();

    const next = await startSwarm(store);
    next.step(SETTLE_FRAMES);
    expect(next.config.music.volume === lowered && next.musicBusVolume() === lowered, `the next session starts at the saved music volume (${next.config.music.volume}, bus ${next.musicBusVolume()})`);
    next.world.stop();
}

async function main(): Promise<void> {
    log("--- swarm music follows the game phases");
    const run = await startSwarm(new MemorySaveDataStore());
    const title = await checkTitleMusic(run);
    const gameplay = title === undefined ? undefined : await checkGameplayMusic(run, title);
    if (gameplay !== undefined) {
        checkPauseDucking(run, gameplay);
        await checkBossMusic(run, gameplay);
        checkGameOverFade(run);
    }
    run.world.stop();

    log("--- swarm music volume setting");
    const store = new MemorySaveDataStore();
    const settingsRun = await startSwarm(store);
    const settingsTitle = await checkTitleMusic(settingsRun);
    if (settingsTitle !== undefined) await checkMusicVolume(settingsRun, store, settingsTitle);

    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    if (failures > 0) {
        console.error(`${failures} swarm music integration failures`);
        process.exit(1);
    }
    log("swarm music integration test OK");
}

void main();
