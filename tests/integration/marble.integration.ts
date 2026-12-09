import {readFileSync, readdirSync} from "fs";
import {join, resolve} from "path";
import {App, EntityQuery} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../src/engine/audio";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import {MS_PER_SECOND, Vec} from "../../src/engine/math";
import type {ReadonlyVec} from "../../src/engine/math";
import {Velocity} from "../../src/engine/motion";
import {inflate, RenderMesh} from "../../src/engine/rendering/3d";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {LocalPosition} from "../../src/engine/translation";
import {Ansi, AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {UiText} from "../../src/engine/ui";
import {BannerText, CheckpointMarker, Marble, MovingPlatform} from "../../demo/marble/scripts/components";
import {MarbleConfig, MarbleState} from "../../demo/marble/generated/config";
import {MARBLE_PROJECT, startCellsDemo} from "../support/demoProjects";

const SOUNDS_DIRECTORY = resolve(__dirname, "..", "..", "demo", "marble", "sounds");
const TERMINAL_SIZE = {columns: 120, rows: 40};
const TICKS_PER_SECOND = 60;
const FRAME_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const MAX_LEG_FRAMES = 20 * TICKS_PER_SECOND;
const SETTLE_FRAMES = 30;
const STEER_GAIN = 1.2;
const STEER_DAMPING = 1;
const STEER_DEAD_ZONE = 0.2;
const REACHED_UNITS = 0.5;
const BOARDING_UNITS = 0.3;
const GAP_EDGE_Z = -0.9;
const ACROSS_GAP_Z = 1.9;
const LANDING_Z = 2.6;
const NO_FALLS = 0;
const ONE_FALL = 1;
const ONE_PLAY = 1;
const NOTHING = 0;
const POSITION_TOLERANCE = 0.05;

type Waypoint = readonly [x: number, z: number];

const INTO_THE_LEFT_RAIL: readonly Waypoint[] = [[2, -4.5], [-7, -4.5]];
const TO_GAP: readonly Waypoint[] = [[3, -4.5], [3, -2], [-1, -2], [-1, GAP_EDGE_Z]];
const TO_CHECKPOINT: readonly Waypoint[] = [[4.6, 2.3]];
const INTO_HOLE: readonly Waypoint[] = [[4.6, 4.4], [0, 4.2]];
const ALONG_THE_LEDGE: readonly Waypoint[] = [[4.6, 4.7], [1.5, 5.25], [-1.5, 5.25], [-4.4, 4.7]];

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
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));

interface Play {
    readonly file: string;
    readonly voice: number;
    readonly gain: number;
    readonly loop: boolean;
}

class MarbleAudioLog {
    public readonly plays: Play[] = [];
    public voiceGainChanges = NOTHING;
    public voiceRateChanges = NOTHING;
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
                else if (command.kind === "play") this.plays.push({file: this.clipFiles.get(command.clip) ?? "?", voice: command.voice, gain: command.gain, loop: command.loop});
                else if (command.kind === "setVoiceGain") this.voiceGainChanges++;
                else if (command.kind === "setVoiceRate") this.voiceRateChanges++;
            }
        }
        this.player.clear();
    }

    public playsOf(file: string): Play[] {
        return this.plays.filter(play => play.file === file);
    }

    private fileOf(bytes: Uint8Array): string {
        return this.soundFiles.find(sound => sound.bytes.length === bytes.length && sound.bytes.every((byte, i) => byte === bytes[i]))?.file ?? "?";
    }
}

class MarbleDriver {
    private readonly input: Input;
    private readonly marbles: EntityQuery<[typeof Marble, typeof LocalPosition, typeof Velocity]>;
    private readonly platforms: EntityQuery<[typeof MovingPlatform, typeof LocalPosition]>;
    private held = new Set<Key>();

    public constructor(private readonly world: DebugWorld, private readonly audio: MarbleAudioLog) {
        this.input = world.resources.getOrCreate(Input);
        this.marbles = new EntityQuery(world, [Marble, LocalPosition, Velocity]);
        this.platforms = new EntityQuery(world, [MovingPlatform, LocalPosition]);
    }

    public get state(): MarbleState {
        return this.world.resources.get(MarbleState);
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.audio.drain();
        }
    }

    public marble(): {x: number; y: number; z: number; vx: number; vz: number} {
        let found = {x: 0, y: 0, z: 0, vx: 0, vz: 0};
        this.marbles.stream({read: {position: LocalPosition, velocity: Velocity}}).consume(row => {
            found = {x: row.position.x, y: row.position.y, z: row.position.z, vx: row.velocity.xUnitsPerSecond, vz: row.velocity.zUnitsPerSecond};
        });
        return found;
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public stepUntil(done: () => boolean): boolean {
        for (let frame = 0; frame < MAX_LEG_FRAMES && !done(); frame++) this.step();
        return done();
    }

    public release(): void {
        this.hold([]);
    }

    public follow(route: readonly Waypoint[], stop: () => boolean = () => false): boolean {
        for (const [x, z] of route) {
            if (!this.steerUntil(() => x, () => z, () => this.near(x, z) || stop())) return false;
            if (stop()) return true;
        }
        return true;
    }

    public rideThePlatform(): boolean {
        const waited = this.steerUntil(() => this.marble().x, () => GAP_EDGE_Z, () => Math.abs(this.platformX() - this.marble().x) < BOARDING_UNITS);
        return waited && this.steerUntil(() => this.platformX(), () => LANDING_Z, () => this.marble().z > ACROSS_GAP_Z);
    }

    private steerUntil(targetX: () => number, targetZ: () => number, done: () => boolean): boolean {
        for (let frame = 0; frame < MAX_LEG_FRAMES; frame++) {
            if (done()) return true;
            const marble = this.marble();
            const pushX = STEER_GAIN * (targetX() - marble.x) - STEER_DAMPING * marble.vx;
            const pushZ = STEER_GAIN * (targetZ() - marble.z) - STEER_DAMPING * marble.vz;
            const keys: Key[] = [];
            if (pushX > STEER_DEAD_ZONE) keys.push(Key.D);
            else if (pushX < -STEER_DEAD_ZONE) keys.push(Key.A);
            if (pushZ > STEER_DEAD_ZONE) keys.push(Key.W);
            else if (pushZ < -STEER_DEAD_ZONE) keys.push(Key.S);
            this.hold(keys);
            this.step();
        }
        return done();
    }

    private near(x: number, z: number): boolean {
        const marble = this.marble();
        return Math.hypot(x - marble.x, z - marble.z) < REACHED_UNITS;
    }

    private platformX(): number {
        let x = 0;
        this.platforms.stream({read: {position: LocalPosition}}).consume(row => {
            x = row.position.x;
        });
        return x;
    }

    private hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }
}

function litMarkerPositions(world: DebugWorld): string[] {
    const lit: string[] = [], litColor = world.resources.get(MarbleConfig).checkpointLitColor;
    new EntityQuery(world, [CheckpointMarker, LocalPosition, RenderMesh]).stream({read: {position: LocalPosition, mesh: RenderMesh}}).consume(row => {
        if (row.mesh.color === litColor) lit.push(`${row.position.x},${row.position.z}`);
    });
    return lit;
}

function bannerShown(world: DebugWorld): string {
    let shown = "";
    new EntityQuery(world, [BannerText, UiText]).stream({read: {label: UiText}}).consume(row => {
        shown = row.label.text;
    });
    return shown;
}

function at(marble: {x: number; z: number}, point: ReadonlyVec<3>): boolean {
    return Math.abs(marble.x - Vec.x(point)) < POSITION_TOLERANCE && Math.abs(marble.z - Vec.z(point)) < POSITION_TOLERANCE;
}

async function main(): Promise<void> {
    consoleOverride.addConsoleEventListener(errorRecorder);
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, inflate});
    const world = new App({platform}).createDebugWorld();
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const audio = new MarbleAudioLog();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), MARBLE_PROJECT);
    audio.install(world);
    const driver = new MarbleDriver(world, audio), config = world.resources.get(MarbleConfig);
    const screen = () => Ansi.strip(terminal.text());
    const start = Vec.alloc3();
    Vec.copy(start, driver.state.checkpointUnits);

    driver.step(SETTLE_FRAMES);
    expect(screen().includes("Time 0.0 s   Falls 0"), "the status line shows a stopped clock and no falls before any tilt");
    expect(litMarkerPositions(world).length === ONE_PLAY, `only the start pad is lit (${litMarkerPositions(world).join(" | ")})`);
    expect(screen().includes(config.startText), "before any tilt the banner says how to play");
    expect(audio.playsOf("roll.wav").some(play => play.loop), "the rolling loop starts as a looping voice");

    expect(driver.follow(INTO_THE_LEFT_RAIL, () => audio.playsOf("bump.wav").length > NOTHING), "rolling hard into the left rail plays a bump");
    expect(bannerShown(world) === "", `the how-to-play banner goes once the board tilts ("${bannerShown(world)}")`);
    expect(audio.playsOf("bump.wav").every(play => play.gain > NOTHING && play.gain <= config.bump.volume), `bumps stay within the configured volume (${audio.playsOf("bump.wav").map(play => play.gain.toFixed(2)).join(", ")})`);
    expect(driver.follow(TO_GAP) && driver.rideThePlatform() && driver.follow(TO_CHECKPOINT, () => audio.playsOf("checkpoint.wav").length > NOTHING), "the marble rolls through the first lanes, rides the platform and reaches the checkpoint");
    driver.step();
    expect(audio.playsOf("checkpoint.wav").length === ONE_PLAY, "reaching the checkpoint chimes once");
    expect(screen().includes(config.checkpointText), "the checkpoint banner shows");
    expect(!Vec.equals(start, driver.state.checkpointUnits) && litMarkerPositions(world).length === ONE_PLAY, `the checkpoint marker took over from the start pad (${litMarkerPositions(world).join(" | ")})`);
    expect(audio.voiceGainChanges > NOTHING && audio.voiceRateChanges > NOTHING, `rolling changes the loop's volume and pitch (${audio.voiceGainChanges} gain, ${audio.voiceRateChanges} rate changes)`);
    expect(driver.state.elapsedMs > NOTHING, `the clock runs once the board tilts (${driver.state.elapsedMs.toFixed(0)} ms)`);

    driver.follow(INTO_HOLE, () => driver.state.falls > NO_FALLS);
    driver.release();
    driver.stepUntil(() => driver.state.falls > NO_FALLS);
    expect(driver.state.falls === ONE_FALL && audio.playsOf("fall.wav").length === ONE_PLAY, `rolling into the hole counts one fall and plays the fall sound (${driver.state.falls} falls)`);
    expect(at(driver.marble(), driver.state.checkpointUnits), "the fallen marble respawns on the checkpoint");
    expect(bannerShown(world) === config.fallText, `the fall banner shows ("${bannerShown(world)}")`);
    expect(audio.playsOf("checkpoint.wav").length === ONE_PLAY, "respawning on the checkpoint does not chime again");

    expect(driver.follow(ALONG_THE_LEDGE, () => driver.state.won), "the ledge along the far rail leads past the hole to the goal");
    driver.release();
    const wonAtMs = driver.state.elapsedMs;
    driver.step(SETTLE_FRAMES);
    expect(driver.state.won && audio.playsOf("goal.wav").length === ONE_PLAY, "the goal wins and plays its jingle once");
    expect(driver.state.elapsedMs === wonAtMs, "the clock stops at the goal");
    expect(screen().includes("Goal in"), "the win banner shows");

    driver.tap(Key.R);
    driver.step();
    const restarted = driver.state;
    expect(!restarted.won && restarted.falls === NO_FALLS && restarted.elapsedMs === NOTHING, "R restarts with the starting state");
    expect(at(driver.marble(), restarted.checkpointUnits) && Vec.equals(restarted.checkpointUnits, start), "the restart puts the marble back on the start pad");
    expect(errors.length === NOTHING, `no errors logged${errors.length > NOTHING ? ": " + errors.join(" | ") : ""}`);

    consoleOverride.removeConsoleEventListener(errorRecorder);
    if (failures > 0) {
        console.error(`${failures} marble failures`);
        process.exit(1);
    }
    log("marble OK");
    process.exit(0);
}

void main();
