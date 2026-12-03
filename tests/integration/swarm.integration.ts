import {readFileSync} from "fs";
import {join} from "path";
import {App, commandBufferOf, EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity} from "../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../src/engine/audio";
import {ANY_PAD, GamepadAxis, GamepadButton, Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import type {Modifiers} from "../../src/engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../src/engine/input/gamepadSettings";
import {GAMEPAD_CHANNEL_NAME} from "../../src/engine/input/gamepadCommands";
import {readGamepadCommand} from "../../src/engine/input/gamepadCommandDecoding";
import type {GamepadCommand} from "../../src/engine/input/gamepadCommandDecoding";
import {Velocity} from "../../src/engine/motion";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {Camera, GREEN_SHIFT, RED_SHIFT, TextColor, TextSprite} from "../../src/engine/rendering";
import {LocalPosition} from "../../src/engine/translation";
import {SphereCollider} from "../../src/engine/physics";
import {MemoryPixelPresenter, PixelRenderSettings, RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalScreen} from "../support/terminalScreen";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../support/demoProjects";
import {BombShockwave, Bullet, Explosive, Homing, Needle, Ricochet, Spark} from "../../demo/swarm/scripts/combat/combatComponents";
import {Boss, BossPhase, ExplosionChain, Juggernaut, JuggernautAction} from "../../demo/swarm/scripts/bosses/bossComponents";
import {Dasher, DasherPhase, Spitter, Splitter} from "../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy, EnemyShot, Scatter} from "../../demo/swarm/scripts/enemies/enemyComponents";
import {ScorePopup, SwarmEffect} from "../../demo/swarm/scripts/fx/fxComponents";
import {FIRST_SHIP_MODEL, Ship} from "../../demo/swarm/scripts/player/shipComponents";
import {SwarmArenaFrame} from "../../demo/swarm/scripts/arena/arenaComponents";
import {SwarmHud} from "../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu} from "../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmSettingsMenu} from "../../demo/swarm/scripts/ui/settings/settingsComponents";
import {BossKind, SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../demo/swarm/generated/config";
import {unlockEverySwarmOption} from "../support/swarmProgress";
import {fullLogoRow} from "../support/swarmScreens";
import {ShipPreviewImages} from "../../demo/swarm/scripts/ui/title/shipPreview";
import {shipStatsText} from "../../demo/swarm/scripts/ui/title/titleText";
import {quitConfirmArmed} from "../../demo/swarm/scripts/flow/quitConfirm";
import {titleMenuOf, TitleScores} from "../../demo/swarm/scripts/ui/title/titleMenu";
import {pinSwarmPerfLoad, SWARM_PERF_WAVE} from "../support/swarmPerfLoad";
import type {AugmentConfig, BossStats, HintText, RumbleConfig, ShipModel} from "../../demo/swarm/generated/config";
import {arenaLimitOf} from "../../demo/swarm/scripts/bosses/bossActions";
import {bossHitPointsAt, bossKindAt, isBossWave, TWIN_LANCER_BODIES} from "../../demo/swarm/scripts/bosses/bossWaves";
import {bossBarText} from "../../demo/swarm/scripts/ui/hud/hudBossBar";
import {MAX_HIT_SOUNDS_PER_FRAME} from "../../demo/swarm/scripts/audio/sounds";
import {augmentsOwned, picksOf} from "../../demo/swarm/scripts/augments/augmentPicks";
import {offerAugments} from "../../demo/swarm/scripts/augments/augmentOffers";
import {ShipLoadout} from "../../demo/swarm/scripts/augments/shipLoadout";
import {shipLoadoutOf, teamLoadoutOf} from "../../demo/swarm/scripts/augments/shipLoadouts";
import {scheduledPickAfter} from "../../demo/swarm/scripts/augments/augmentSchedule";
import {shockwaveFor} from "../../demo/swarm/scripts/fx/effects";
import {difficultyAt, scaledHitPoints, shipModelAt} from "../../demo/swarm/scripts/flow/runOptions";
import {TITLE_SCENE_FILE} from "../../demo/swarm/scripts/flow/runTransitions";
import {PrefabSpawner, SceneLoader} from "../../src/engine/scene";
import {formatHudLines, UiBox, UiFocus, UiImage, UiSize, UiText} from "../../src/engine/ui";
import type {PrefabAsset, SpawnedPrefab} from "../../src/engine/scene";
import {Sprite} from "../../src/engine/rendering/2d";
import {SpriteAnimator} from "../../src/engine/animation";
import type {SpriteAnimation} from "../../src/engine/animation";
import {seededSwarmFiles} from "../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../support/demoFrameHashScripts";
import {rampStepsAt, waveCurveValueAt} from "../../demo/swarm/scripts/waves/waveCurves";
import {FULL_TURN_RAD, HALF} from "../../src/engine/math/units";
import {bossHitPointsScaleOf, FULL_ARENA_SCALE, scaledEnemyCount, SwarmArena} from "../../demo/swarm/scripts/arena/arena";
import {comboMultiplierOf} from "../../demo/swarm/scripts/fx/killScoring";
import {HitFlashes} from "../../demo/swarm/scripts/fx/hitFlashes";
import {KillEffects, PopupAnchor} from "../../demo/swarm/scripts/fx/popups";
import {simulationStepMs} from "../../demo/swarm/scripts/session";
import type {SpriteImage} from "../../src/engine/rendering/2d";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const REFERENCE_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1280, heightPx: 720};
const FULL_HD_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1920, heightPx: 1080};
const LAPTOP_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1366, heightPx: 768};
const LARGE_TERMINAL_SIZE = {columns: 200, rows: 61};
const SMALL_TERMINAL_SIZE = {columns: 80, rows: 24};
const REFERENCE_PIXELS_PER_SCREEN_UNIT = 8;
const FULL_HD_PIXELS_PER_SCREEN_UNIT = 12;
const ARENA_SAMPLE_WAVE = 4;
const ARENA_SAMPLE_SPAWNS = 8;
const NO_MASK_UNITS = 0;
const HINT_STICK_DRIFT = 0.1;
const HINT_AUGMENT_CHOICES: readonly number[] = [0, 1, 2];
const SETTLE_FRAMES = 3;
const RESTART_FRAMES = 2;
const MAX_WAIT_FRAMES = 90 * FRAMES_PER_SECOND;
const SAFE_LIVES = 99;
const LAST_LIFE = 1;
const SECOND_TO_LAST_LIFE = LAST_LIFE + 1;
const ALIGN_TOLERANCE_UNITS = 1;
const MIN_BOMB_TARGETS = 3;
const SECOND_WAVE = 2;
const PERF_MIN_WAVE_ENEMIES = 2000;
const PERF_SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const PERF_MEASURED_FRAMES = 120;
const PERF_MIN_ENEMIES_ALIVE = 1000;
const WAVE_10_STEP_BUDGET_MS = 50;
const MS_DECIMALS = 2;
const OCTANTS = 8;
const OCTANT_RAD = Math.PI / 4;
const BACKGROUND_RGB = 0x000000;
const HUD_BAND_PX = 16;
const KEEP_LAST_FRAME = 1;
const NO_KEYS: readonly Key[] = [];
const SWARMER_PREFAB_SUFFIX = "swarmer.prefab.json";
const PAD = 0;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const PRESSED = true;
const NOT_PRESSED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const STICK_AT_REST = 0;
const FULL_STICK = 1;
const HALF_DEFLECTED_STICK = DEFAULT_STICK_DEADZONE_FRACTION + HALF * (FULL_STICK - DEFAULT_STICK_DEADZONE_FRACTION);
const STICK_BELOW_FIRE_THRESHOLD = 0.4;
const STICK_AIM_RAD = -Math.PI / 3;
const STICK_MEASURED_FRAMES = 10;
const STICK_FIRE_FRAMES = 30;
const HALF_SPEED_TOLERANCE = 0.01;
const AIM_TOLERANCE_RAD = 0.01;
const UNIT_DECIMALS = 2;
const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "demo", "swarm", "sounds");
const CORE_SOUND_FILES = ["shoot.wav", "hit.wav", "bomb.wav", "waveStart.wav", "gameOver.wav", "musicTitle.wav", "musicGameplay.wav"] as const;
const ENEMY_SOUND_FILES = ["enemyShot.wav", "burst.wav"] as const;
const BOSS_SOUND_FILES = ["bossWarning.wav", "bossDefeated.wav", "musicBoss.wav"] as const;
const CUE_SOUND_FILES = ["uiNavigate.wav", "uiConfirm.wav", "augmentOffered.wav", "augmentPicked.wav", "reroll.wav", "skip.wav", "unlock.wav", "bossIntro.wav", "heartbeat.wav", "newHighScore.wav"] as const;
const SOUND_FILES = [...CORE_SOUND_FILES, ...ENEMY_SOUND_FILES, ...BOSS_SOUND_FILES, ...CUE_SOUND_FILES] as const;
const UNMATCHED_CLIP = "unmatched";
const NO_PLAYS = 0;
const ONE_PLAY = 1;
const FIRST_WAVE_START_PLAYS = 1;
const SECOND_WAVE_START_PLAYS = 2;
const NO_GAMEPAD_COMMANDS = 0;
const HIDDEN_OPACITY = 0;
const ONE_SHOCKWAVE = 1;
const FIRST_CHOICE = 0;
const FIRST_CHOICE_NUMBER = 1;
const ONE_PICK = 1;
const ONE_BOMB = 1;
const FOLLOW_FRAMES = 5;
const POSITION_TOLERANCE_UNITS = 0.01;
const RELATIVE_TOLERANCE = 1e-9;
const UNSCALED = 1;
const CHOICE_KEYS: readonly Key[] = [Key.Num1, Key.Num2, Key.Num3];
const HELD_INTERMISSION_MS = 600000;
const BULLET_CLEAR_FRAMES = 90;
const MAGAZINE_FIRE_FRAMES = 20;
const TEST_LIVES = 5;
const BEHAVIOUR_OFFSET_UNITS = 20;
const SPAWN_AND_ACT_FRAMES = 2;
const ONE_LIFE = 1;
const ONE_ENEMY = 1;
const ONE_ENEMY_SHOT = 1;
const ONE_BULLET = 1;
const ONE_DAMAGE_THROUGH_ARMOUR = 1;
const MIN_HIT_DAMAGE = 1;
const NO_SPLIT = 0;
const NO_HIT_POINTS = 0;
const NO_BOUNCES_LEFT = 0;
const ONE_BOUNCE = 1;
const FIRE_FRAMES = 2;
const EDGE_INSET_UNITS = 0.5;
const TEST_BULLET_SPEED_UNITS_PER_SECOND = 90;
const NEEDLE_TEST_DAMAGE = 3;
const NEEDLE_TEST_LOSS_PER_HIT = 1;
const NEEDLE_LINGER_FRAMES = 10;
const HOMING_TEST_TURN_RAD_PER_SECOND = Math.PI;
const HOMING_TEST_SEARCH_UNITS = 30;
const HOMING_TARGET_OFFSET_UNITS = 12;
const HOMING_FRAMES = 4;
const EXPLOSIVE_TEST_RADIUS_UNITS = 4;
const EXPLOSIVE_TEST_DAMAGE = 2;
const EXPLOSIVE_NEIGHBOUR_OFFSET_UNITS = 2;
const TWO_KILLS = 2;
const SWARMER_KILL_DAMAGE = 1;
const SPLITTER_PREFAB_SUFFIX = "splitter.prefab.json";
const SPITTER_PREFAB_SUFFIX = "spitter.prefab.json";
const ARMOURED_PREFAB_SUFFIX = "armoured.prefab.json";
const BRUTE_PREFAB_SUFFIX = "brute.prefab.json";
const DASHER_PREFAB_SUFFIX = "dasher.prefab.json";
const FIRST_TIER = 0;
const ONE_KILL = 1;
const NO_COMBO = 0;
const COMBO_LAPSE_EXTRA_FRAMES = 2;
const FLASH_FADE_FRAMES = 10;
const HIT_STOP_SETTLE_FRAMES = 15;
const SHAKE_SETTLE_FRAMES = 60;
const FLOODED_POPUPS = 20;
const POPUP_TEXT = "+1";
const NO_OFFSET = 0;
const WHITE_CHANNEL = 255;
const ALPHA_OFFSET = 3;
const TRANSPARENT_ALPHA = 0;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const NOT_PICKED = 0;
const PICK_SEARCH_WAVES = 100;
const LAST_LIFE_TEXT = "LAST LIFE";
const FIRST_CYCLE = 0;
const SECOND_CYCLE = 1;
const ONE_HIT_POINT = 1;
const BOMB_TEST_OFFSET_UNITS = 8;
const WALL_INSET_UNITS = 1;
const ONE_BOSS = 1;
const NO_BOSSES = 0;
const NO_ENEMIES = 0;
const ONE_KILL_REWARD = 1;
const MIN_CHAINED_EXPLOSIONS = 3;
const BOSS_PERF_WARMUP_FRAMES = 60;
const HEARTBEAT_CHECK_INVULNERABLE_MS = 5000;
const NOT_INVULNERABLE_MS = 0;
const EXTRA_FRAME = 1;
const BOSS_WAVE_STEP_BUDGET_MS = 50;
const ORBIT_FRAMES = 30;
const ANGLE_TOLERANCE_RAD = 0.01;
const RIGHTWARD_X = 1;
const LEVEL_Y = 0;
const SPARE_BOSSES = true;
const INCLUDING_BOSSES = false;
const PERCENT = 100;
const PAUSE_BUTTON_COUNT = Object.keys(SwarmPauseAction).length;
const PAUSE_TITLE = "P A U S E D";
const FIRST_LOGO_ROW = 0;
const NO_REROLLS_TEXT = "no rerolls left";
const LINE_BREAK = "\n";
const HUD_STATUS_MARK = "SCORE ";
const PAUSE_FREEZE_FRAMES = 30;
const RESUME_FRAMES = 10;
const MENU_SWAP_FRAMES = 6;
const MAX_SCENE_FRAMES = 30;
const MIN_PAUSE_ENEMIES = 5;
const SCORE_BEFORE_RESTART = 1234;
const SHIP_MODEL_COUNT = 3;
const DIFFICULTY_COUNT = 2;
const SECOND_SHIP_MODEL = FIRST_SHIP_MODEL + 1;
const NORMAL_DIFFICULTY = 0;
const HARD_DIFFICULTY = 1;
const ONE_REROLL = 1;
const NO_REROLLS = 0;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};

type SoundFile = typeof SOUND_FILES[number];
type ClipFile = SoundFile | typeof UNMATCHED_CLIP;

interface PlayedClip {
    readonly clip: number;
    readonly voice: number;
    readonly loop: boolean;
    readonly gain: number;
}

const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];
const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
const GAMEPAD_CHANNEL_WARNING = `"${GAMEPAD_CHANNEL_NAME}" host commands`;
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
const gamepadChannelWarnings: string[] = [];
errorRecorder.warn = (...data: unknown[]) => {
    const text = data.map(String).join(" ");
    if (text.includes(GAMEPAD_CHANNEL_WARNING)) gamepadChannelWarnings.push(text);
};
consoleOverride.addConsoleEventListener(errorRecorder);

function octantOf(dx: number, dy: number): number {
    return ((Math.round(Math.atan2(dy, dx) / OCTANT_RAD) % OCTANTS) + OCTANTS) % OCTANTS;
}

interface EnemyOffset {
    readonly dx: number;
    readonly dy: number;
    readonly distance: number;
    readonly radius: number;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

function rumbleOf(config: RumbleConfig): GamepadCommand {
    return {kind: "rumble", pad: ANY_PAD, durationMs: config.durationMs, strongMagnitude: config.strongMagnitude, weakMagnitude: config.weakMagnitude};
}

function describeCommands(commands: readonly GamepadCommand[]): string {
    return JSON.stringify(commands);
}

function areOnly(commands: readonly GamepadCommand[], expected: GamepadCommand): boolean {
    return commands.length === 1 && JSON.stringify(commands[0]) === JSON.stringify(expected);
}

class SwarmHostCommandLog {
    private readonly player = new MemoryHostCommandPlayer();
    private readonly reader = new HostCommandReader();
    private readonly fileBytes = new Map<SoundFile, Uint8Array>(SOUND_FILES.map(file => [file, new Uint8Array(readFileSync(join(SOUNDS_DIRECTORY, file)))]));
    private readonly clipFiles = new Map<number, ClipFile>();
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
                    this.plays.push({clip: command.clip, voice: command.voice, loop: command.loop, gain: command.gain});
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
        return this.plays.filter(play => this.clipFiles.get(play.clip) === file);
    }

    public mostPlaysInOneFrameOf(file: SoundFile): number {
        let most = NO_PLAYS;
        for (const [clip, count] of this.mostPlaysInOneFrame) if (this.clipFiles.get(clip) === file) most = Math.max(most, count);
        return most;
    }

    public isStopped(voice: number): boolean {
        return this.stoppedVoices.has(voice);
    }

    public loadedFiles(): ClipFile[] {
        return [...this.clipFiles.values()];
    }

    private fileOf(bytes: Uint8Array): ClipFile {
        for (const [file, expected] of this.fileBytes) if (sameBytes(bytes, expected)) return file;
        return UNMATCHED_CLIP;
    }
}

function swarmQueries(world: DebugWorld) {
    return {
        enemies: new EntityQuery(world, [Enemy, LocalPosition, SphereCollider]),
        ship: new EntityQuery(world, [Ship, SphereCollider]),
        bullets: new EntityQuery(world, [Bullet]),
        bulletVelocities: new EntityQuery(world, [Bullet, Velocity]),
        sparks: new EntityQuery(world, [Spark]),
        shockwaves: new EntityQuery(world, [BombShockwave]),
        swarmEffects: new EntityQuery(world, [SwarmEffect]),
        animations: new EntityQuery(world, [SpriteAnimator, LocalPosition]),
        shipSprite: new EntityQuery(world, [Ship, Sprite]),
    };
}

interface ShownAnimation {
    readonly x: number;
    readonly y: number;
}

function animationOf(world: DebugWorld, prefab: PrefabAsset | undefined): SpriteAnimation | undefined {
    if (prefab === undefined) return undefined;
    return world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(SpriteAnimator)?.animation;
}

function closeTo(actual: number, expected: number): boolean {
    return Math.abs(actual - expected) <= RELATIVE_TOLERANCE * Math.max(UNSCALED, Math.abs(expected));
}

function loadoutSnapshot(loadout: ShipLoadout): ShipLoadout {
    return Object.assign(new ShipLoadout(), loadout);
}

function appliesAugment(before: ShipLoadout, after: ShipLoadout, augment: AugmentConfig, minBulletDamage: number): boolean {
    return closeTo(after.fireRateShotsPerSecond, before.fireRateShotsPerSecond * augment.fireRateMultiplier)
        && after.bulletsPerShot === before.bulletsPerShot + augment.bulletsPerShotAdded
        && after.bulletDamage === Math.max(minBulletDamage, before.bulletDamage + augment.bulletDamageAdded)
        && closeTo(after.bulletSpeedUnitsPerSecond, before.bulletSpeedUnitsPerSecond * augment.bulletSpeedMultiplier)
        && closeTo(after.bulletLifetimeMs, before.bulletLifetimeMs * augment.bulletLifetimeMultiplier)
        && after.rearShots === before.rearShots + augment.rearShotsAdded
        && after.magazineCapacity === before.magazineCapacity + augment.magazineCapacityAdded
        && closeTo(after.moveSpeedUnitsPerSecond, before.moveSpeedUnitsPerSecond * augment.moveSpeedMultiplier)
        && closeTo(after.enemySpeedMultiplier, before.enemySpeedMultiplier * augment.enemySpeedMultiplier)
        && closeTo(after.bombRadiusUnits, before.bombRadiusUnits * augment.bombRadiusMultiplier)
        && after.bombEarnedEveryWaves === before.bombEarnedEveryWaves + augment.bombEarnedEveryWavesAdded
        && after.maxLives === Math.max(LAST_LIFE, before.maxLives + augment.maxLivesAdded);
}

class SwarmDriver {
    public readonly input: Input;
    public readonly state: SwarmState;
    private readonly queries: ReturnType<typeof swarmQueries>;
    private held = new Set<Key>();

    public constructor(private readonly world: DebugWorld, private readonly afterStep: () => void) {
        this.input = world.resources.getOrCreate(Input);
        this.state = world.resources.get(SwarmState);
        this.queries = swarmQueries(world);
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.afterStep();
        }
    }

    public runUntil(done: () => boolean, beforeEachStep: () => void, afterEachStep: () => void = () => undefined): boolean {
        for (let frame = 0; frame < MAX_WAIT_FRAMES; frame++) {
            if (done()) return true;
            beforeEachStep();
            this.step();
            afterEachStep();
        }
        return done();
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.input.enqueue({type: "keyUp", key, ...modifiers});
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public connectPad(): void {
        this.input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapPad(button: GamepadButton): void {
        this.input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS});
        this.input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: NOT_PRESSED, value: NO_PRESS});
    }

    public tiltStick(axis: GamepadAxis, value: number): void {
        this.input.enqueue({type: "gamepadAxis", pad: PAD, axis, value});
    }

    public ship(): Ship {
        return this.queries.ship.getSingleton({ship: Ship}).ship as Ship;
    }

    public stickTravelX(value: number, frames: number): number {
        const startX = this.ship().xUnits;
        this.tiltStick(GamepadAxis.LeftX, value);
        this.step(frames);
        this.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
        this.step();
        return Math.abs(this.ship().xUnits - startX);
    }

    public bulletHeadings(): number[] {
        const headings: number[] = [];
        this.queries.bulletVelocities.stream({read: {velocity: Velocity}}).forEach(({velocity}) => {
            headings.push(Math.atan2(velocity.yUnitsPerSecond, velocity.xUnitsPerSecond));
        });
        return headings;
    }

    public enemyCount(): number {
        return this.queries.enemies.enabledEntityCount();
    }

    public bulletCount(): number {
        return this.queries.bullets.enabledEntityCount();
    }

    public sparkCount(): number {
        return this.queries.sparks.enabledEntityCount();
    }

    public shockwaveCount(): number {
        return this.queries.shockwaves.enabledEntityCount();
    }

    public swarmEffectCount(): number {
        return this.queries.swarmEffects.enabledEntityCount();
    }

    public animationCount(): number {
        return this.queries.animations.enabledEntityCount();
    }

    public animationsOf(prefab: PrefabAsset | undefined): ShownAnimation[] {
        const wanted = animationOf(this.world, prefab);
        const shown: ShownAnimation[] = [];
        if (wanted === undefined) return shown;
        this.queries.animations.stream({read: {animator: SpriteAnimator, position: LocalPosition}}).forEach(({animator, position}) => {
            if (animator.animation === wanted) shown.push({x: position.x, y: position.y});
        });
        return shown;
    }

    public shipOpacity(): number | undefined {
        return this.queries.shipSprite.tryGetSingleton({sprite: Sprite})?.sprite.opacity;
    }

    public shipPosition(): {x: number, y: number} {
        const ship = this.ship();
        return {x: ship.xUnits, y: ship.yUnits};
    }

    public enemyOffsets(): EnemyOffset[] {
        const ship = this.ship(), shipX = ship.xUnits, shipY = ship.yUnits;
        const offsets: EnemyOffset[] = [];
        this.queries.enemies.stream({read: {enemy: Enemy, position: LocalPosition, collider: SphereCollider}}).forEach(({enemy, position, collider}) => {
            if (enemy.hitPoints <= 0) return;
            const dx = position.x - shipX, dy = position.y - shipY;
            offsets.push({dx, dy, distance: Math.hypot(dx, dy), radius: collider.radiusUnits});
        });
        return offsets;
    }

    public nearestEnemy(): EnemyOffset | undefined {
        let nearest: EnemyOffset | undefined;
        for (const offset of this.enemyOffsets()) if (nearest === undefined || offset.distance < nearest.distance) nearest = offset;
        return nearest;
    }

    public enemiesWithin(radius: number): number {
        return this.enemyOffsets().filter(offset => offset.distance < radius).length;
    }

    public enemiesTouchingShip(): number {
        const shipRadius = this.queries.ship.getSingleton({collider: SphereCollider}).collider.radiusUnits;
        return this.enemyOffsets().filter(offset => offset.distance <= shipRadius + offset.radius).length;
    }

    public aimAtNearest(): void {
        const target = this.nearestEnemy();
        if (target === undefined) {
            this.hold(NO_KEYS);
            return;
        }
        const octant = octantOf(target.dx, target.dy);
        const directionX = Math.cos(octant * OCTANT_RAD), directionY = Math.sin(octant * OCTANT_RAD);
        const along = target.dx * directionX + target.dy * directionY;
        const offAxisX = target.dx - along * directionX, offAxisY = target.dy - along * directionY;
        const keys = [...FIRE_KEYS_BY_OCTANT[octant]];
        if (Math.hypot(offAxisX, offAxisY) > ALIGN_TOLERANCE_UNITS) keys.push(...MOVE_KEYS_BY_OCTANT[octantOf(offAxisX, offAxisY)]);
        this.hold(keys);
    }

    public ramNearest(): void {
        const target = this.nearestEnemy();
        this.hold(target === undefined ? NO_KEYS : MOVE_KEYS_BY_OCTANT[octantOf(target.dx, target.dy)]);
    }
}

function swarmerColorOf(world: DebugWorld): number {
    const spawner = world.resources.get(PrefabSpawner);
    const swarmer = world.resources.get(SwarmConfig).waves.enemies.find(enemy => enemy.prefab?.sourcePath.endsWith(SWARMER_PREFAB_SUFFIX))?.prefab;
    if (swarmer === undefined) throw new Error(`SwarmConfig lists no ${SWARMER_PREFAB_SUFFIX}`);
    const palette = spawner.templateOf(swarmer).rootComponentDefaults(Sprite)?.image?.pattern?.palette;
    if (palette === undefined || palette.length === 0) throw new Error(`${SWARMER_PREFAB_SUFFIX} has no sprite pattern colour`);
    return palette[0].rgb;
}

function firstRegularPickWave(config: SwarmConfig): number {
    for (let wave = config.waves.firstWave; wave < config.waves.firstWave + PICK_SEARCH_WAVES; wave++) {
        if (scheduledPickAfter(config.augments, wave) && !isBossWave(config.bosses, wave)) return wave;
    }
    throw new Error(`SwarmConfig.augments schedules no pick off a boss wave within ${PICK_SEARCH_WAVES} waves`);
}

function checkAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    const augments = config.augments;
    driver.runUntil(() => state.waveEnemyTarget > 0, () => driver.hold(NO_KEYS));
    const pickWave = firstRegularPickWave(config);
    state.wave = pickWave;
    state.lives = SAFE_LIVES;
    const offered = driver.runUntil(() => state.phase === SwarmPhase.Choosing, () => driver.aimAtNearest());
    driver.hold(NO_KEYS);
    driver.step();
    const choices = [...state.augmentChoices];
    expect(offered && choices.length === augments.choices && new Set(choices).size === choices.length,
        `clearing wave ${pickWave} offers ${augments.choices} distinct augments (${choices.map(index => augments.list[index].name).join(", ")})`);
    expect(choices.every(index => screenText().includes(augments.list[index].name) && screenText().includes(augments.list[index].downside)),
        "the banner lists each offered augment with its upside and downside");
    const heldIntermissionMs = state.intermissionRemainingMs;
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Choosing && state.intermissionRemainingMs === heldIntermissionMs && driver.enemyCount() === 0,
        "choosing an augment holds the intermission and spawns no enemies");

    const pickedChoice = Math.max(FIRST_CHOICE, choices.findIndex(index => augments.list[index].fireRateMultiplier !== UNSCALED));
    const picked = augments.list[choices[pickedChoice]];
    const before = loadoutSnapshot(shipLoadoutOf(world, driver.ship().model));
    driver.tap(CHOICE_KEYS[pickedChoice]);
    driver.step();
    const after = shipLoadoutOf(world, driver.ship().model);
    expect(state.phase === SwarmPhase.Playing && picksOf(state.augmentPicks, choices[pickedChoice]) === ONE_PICK,
        `pressing ${pickedChoice + FIRST_CHOICE_NUMBER} picks ${picked.name} and resumes the intermission`);
    expect(appliesAugment(before, loadoutSnapshot(after), picked, config.weapon.minBulletDamage),
        `${picked.name} changes the loadout (fire rate ${before.fireRateShotsPerSecond} -> ${after.fireRateShotsPerSecond})`);
    expect(driver.animationsOf(config.effects.augmentPicked).length > 0, "picking an augment plays the pick burst on the ship");
    driver.step();
    expect(screenText().includes(`${picked.tag} x${ONE_PICK}`), `the HUD lists the owned augment (${picked.tag} x${ONE_PICK})`);
    const shipXBeforeMoving = driver.shipPosition().x;
    driver.hold([Key.D]);
    driver.step(FOLLOW_FRAMES);
    driver.hold(NO_KEYS);
    const burst = driver.animationsOf(config.effects.augmentPicked)[FIRST_CHOICE];
    const ship = driver.shipPosition();
    expect(burst !== undefined && ship.x !== shipXBeforeMoving && Math.abs(burst.x - ship.x) < POSITION_TOLERANCE_UNITS && Math.abs(burst.y - ship.y) < POSITION_TOLERANCE_UNITS,
        `the pick burst follows the moving ship (burst x ${burst?.x.toFixed(MS_DECIMALS)}, ship x ${ship.x.toFixed(MS_DECIMALS)})`);

    const bigBangIndex = augments.list.findIndex(augment => augment.bombRadiusMultiplier !== UNSCALED);
    const baseShockwave = shockwaveFor(config.bomb.shockwaves, config.bomb.radiusUnits);
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [bigBangIndex];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    const radiusUnits = shipLoadoutOf(world, driver.ship().model).bombRadiusUnits;
    const bigShockwave = shockwaveFor(config.bomb.shockwaves, radiusUnits);
    state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
    expect(bigBangIndex >= FIRST_CHOICE && bigShockwave !== baseShockwave && driver.animationsOf(bigShockwave.prefab).length === ONE_SHOCKWAVE
        && driver.animationsOf(baseShockwave.prefab).length === 0,
        `after ${augments.list[bigBangIndex]?.name} the bomb plays the ${bigShockwave.radiusUnits}-unit shockwave instead of the ${baseShockwave.radiusUnits}-unit one (radius ${radiusUnits.toFixed(MS_DECIMALS)})`);
    driver.step(SETTLE_FRAMES);
}

function pickAugment(driver: SwarmDriver, augment: number): void {
    driver.state.phase = SwarmPhase.Choosing;
    driver.state.augmentChoices = [augment];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
}

function checkWeaponAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, list = config.augments.list;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    driver.hold(NO_KEYS);
    driver.step(BULLET_CLEAR_FRAMES);
    const scattershot = list.findIndex(augment => augment.bulletsPerShotAdded > 0);
    const rearGun = list.findIndex(augment => augment.rearShotsAdded > 0);
    pickAugment(driver, scattershot);
    pickAugment(driver, rearGun);
    const loadout = shipLoadoutOf(world, driver.ship().model);
    driver.hold([Key.Right]);
    driver.step();
    driver.hold(NO_KEYS);
    const headings = driver.bulletHeadings();
    const forward = headings.filter(heading => Math.abs(heading) < Math.PI / OCTANTS).length;
    const backward = headings.filter(heading => Math.abs(heading) > Math.PI - Math.PI / OCTANTS).length;
    expect(forward === loadout.bulletsPerShot && backward === loadout.rearShots && new Set(headings.map(heading => heading.toFixed(MS_DECIMALS))).size === headings.length,
        `${list[scattershot].name} and ${list[rearGun].name} fire a ${loadout.bulletsPerShot}-bullet fan forward and ${loadout.rearShots} back (${forward} forward, ${backward} back)`);
    expect(driver.animationsOf(config.effects.rearMuzzle).length > 0, "the rear gun shows its muzzle flash");

    const magazine = list.findIndex(augment => augment.magazineCapacityAdded > 0);
    pickAugment(driver, magazine);
    const capacity = shipLoadoutOf(world, driver.ship().model).magazineCapacity;
    expect(capacity > 0 && driver.ship().magazineShots === capacity && screenText().includes(`MAG ${capacity}/${capacity}`),
        `${list[magazine].name} loads a ${capacity}-shot magazine shown on the HUD`);
    driver.hold([Key.Right]);
    driver.step(MAGAZINE_FIRE_FRAMES);
    driver.hold(NO_KEYS);
    const spent = driver.ship().magazineShots;
    const refilled = driver.runUntil(() => driver.ship().magazineShots === capacity, () => driver.hold(NO_KEYS));
    expect(spent < capacity && refilled && driver.animationsOf(config.effects.magazineFull).length > 0,
        `firing spends the magazine (${spent.toFixed(MS_DECIMALS)} left) and a full refill pings on the ship`);
    driver.step(BULLET_CLEAR_FRAMES);
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function enemyPrefabEndingWith(config: SwarmConfig, suffix: string): PrefabAsset {
    const prefab = config.waves.enemies.find(enemy => enemy.prefab?.sourcePath.endsWith(suffix))?.prefab;
    if (prefab === undefined) throw new Error(`SwarmConfig lists no ${suffix}`);
    return prefab;
}

function spawnAt(world: DebugWorld, prefab: PrefabAsset | undefined, x: number, y: number): SpawnedPrefab {
    if (prefab === undefined) throw new Error("the test needs a prefab to spawn");
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab);
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

interface ShownEnemy {
    readonly enemy: Enemy;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

function enemyMatching(world: DebugWorld, matches: (enemy: Enemy) => boolean): ShownEnemy | undefined {
    let found: ShownEnemy | undefined;
    const query = new EntityQuery(world, [Enemy, Sprite, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}}).forEach(({enemy, sprite, position}) => {
        if (found === undefined && enemy.hitPoints > 0 && matches(enemy)) found = {enemy, sprite, x: position.x, y: position.y};
    });
    query.dispose();
    return found;
}

function liveHitPoints(world: DebugWorld): number[] {
    const hitPoints: number[] = [];
    const query = new EntityQuery(world, [Enemy]);
    query.stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
        if (enemy.hitPoints > 0) hitPoints.push(enemy.hitPoints);
    });
    query.dispose();
    return hitPoints.sort((a, b) => a - b);
}

function bombAndStep(driver: SwarmDriver): void {
    driver.state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
}

function clearField(driver: SwarmDriver): void {
    bombAndStep(driver);
    bombAndStep(driver);
    driver.step(SPAWN_AND_ACT_FRAMES);
}

function checkSplitterAndSpitter(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, sideX: number, shipY: number): void {
    const state = driver.state;
    const spawner = world.resources.get(PrefabSpawner);
    const enemyShots = new EntityQuery(world, [EnemyShot]);
    const splitterPrefab = enemyPrefabEndingWith(config, SPLITTER_PREFAB_SUFFIX);
    const splitCount = spawner.templateOf(splitterPrefab).rootComponentDefaults(Splitter)?.spawnCount ?? NO_SPLIT;
    spawnAt(world, splitterPrefab, sideX, shipY);
    driver.step();
    const splitterAlone = driver.enemyCount() === ONE_ENEMY;
    bombAndStep(driver);
    driver.step();
    expect(splitterAlone && splitCount > 0 && driver.enemyCount() === splitCount, `a splitter death spawns ${splitCount} swarmers (${driver.enemyCount()} enemies after the bomb)`);
    clearField(driver);

    const spitterPrefab = enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX);
    const shotPrefab = spawner.templateOf(spitterPrefab).rootComponentDefaults(Spitter)?.projectile;
    const livesBeforeShot = state.lives;
    const ship = driver.shipPosition();
    spawnAt(world, shotPrefab, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && driver.ship().invulnerableRemainingMs > 0 && enemyShots.enabledEntityCount() === 0,
        `a spitter projectile costs a life and is spent (${livesBeforeShot} -> ${state.lives})`);
    spawnAt(world, shotPrefab, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && enemyShots.enabledEntityCount() === ONE_ENEMY_SHOT, "an invulnerable ship ignores spitter projectiles");
    bombAndStep(driver);
    driver.step();
    expect(enemyShots.enabledEntityCount() === 0, "a bomb clears spitter projectiles");

    const shotSoundsBefore = audio.playsOf("enemyShot.wav").length;
    spawnAt(world, spitterPrefab, sideX, shipY);
    const fired = driver.runUntil(() => enemyShots.enabledEntityCount() > 0, () => driver.hold(NO_KEYS));
    expect(fired && audio.playsOf("enemyShot.wav").length > shotSoundsBefore, `a spitter fires at the ship with its shot sound (${audio.playsOf("enemyShot.wav").length - shotSoundsBefore} plays)`);
    clearField(driver);
    enemyShots.dispose();
}

function checkArmourAndNeedles(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number, shipY: number): void {
    spawnAt(world, enemyPrefabEndingWith(config, ARMOURED_PREFAB_SUFFIX), sideX, shipY);
    driver.step();
    const target = enemyMatching(world, enemy => enemy.armour > 0);
    if (target === undefined) {
        expect(false, "an armoured enemy spawned for the armour check");
    } else {
        const armour = target.enemy.armour, hitPointsBefore = target.enemy.hitPoints;
        spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = armour + ONE_DAMAGE_THROUGH_ARMOUR;
        driver.step(SPAWN_AND_ACT_FRAMES);
        const hitPointsAfterHit = target.enemy.hitPoints;
        const moved = enemyMatching(world, enemy => enemy === target.enemy) ?? target;
        spawnAt(world, config.weapon.bullet, moved.x, moved.y).rootComponent(Bullet).remainingDamage = armour;
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(hitPointsAfterHit === hitPointsBefore - ONE_DAMAGE_THROUGH_ARMOUR,
            `armour ${armour} turns a ${armour + ONE_DAMAGE_THROUGH_ARMOUR}-damage bullet into ${hitPointsBefore - hitPointsAfterHit} damage`);
        expect(target.enemy.hitPoints === hitPointsAfterHit - MIN_HIT_DAMAGE,
            `a ${armour}-damage bullet still deals ${hitPointsAfterHit - target.enemy.hitPoints} damage to armour ${armour}`);
    }
    clearField(driver);

    const brutePrefab = enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX);
    const bruteHitPoints = world.resources.get(PrefabSpawner).templateOf(brutePrefab).rootComponentDefaults(Enemy)?.hitPoints ?? NO_HIT_POINTS;
    spawnAt(world, brutePrefab, sideX, shipY);
    spawnAt(world, brutePrefab, sideX, shipY);
    const needleBullet = spawnAt(world, config.weapon.needleBullet, sideX, shipY);
    needleBullet.rootComponent(Bullet).remainingDamage = NEEDLE_TEST_DAMAGE;
    const needle = new Needle();
    needle.damageLossPerHit = NEEDLE_TEST_LOSS_PER_HIT;
    commandBufferOf(world).addComponent(needleBullet.root, needle);
    driver.step(SPAWN_AND_ACT_FRAMES + NEEDLE_LINGER_FRAMES);
    const remainingHitPoints = liveHitPoints(world);
    const expectedHitPoints = [bruteHitPoints - NEEDLE_TEST_DAMAGE, bruteHitPoints - NEEDLE_TEST_DAMAGE + NEEDLE_TEST_LOSS_PER_HIT];
    expect(JSON.stringify(remainingHitPoints) === JSON.stringify(expectedHitPoints),
        `a lingering needle hits each of two overlapping enemies exactly once (hit points ${remainingHitPoints.join(", ")}, expected ${expectedHitPoints.join(", ")})`);
    clearField(driver);
}

function checkBulletAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, sideX: number, shipY: number): void {
    const state = driver.state, list = config.augments.list;
    const ricochetIndex = list.findIndex(augment => augment.ricochetBouncesAdded > 0);
    pickAugment(driver, ricochetIndex);
    const bouncing = new EntityQuery(world, [Ricochet, Velocity, LocalPosition]);
    driver.hold([Key.Right]);
    driver.step(FIRE_FRAMES);
    driver.hold(NO_KEYS);
    expect(ricochetIndex >= FIRST_CHOICE && bouncing.enabledEntityCount() > 0, `after ${list[ricochetIndex]?.name} fired bullets carry a ricochet`);
    driver.step(BULLET_CLEAR_FRAMES);
    const arena = world.resources.get(SwarmArena);
    const edgeBullet = spawnAt(world, config.weapon.bullet, arena.halfWidthUnits - EDGE_INSET_UNITS, shipY);
    edgeBullet.rootComponent(Velocity).xUnitsPerSecond = TEST_BULLET_SPEED_UNITS_PER_SECOND;
    const ricochet = new Ricochet();
    ricochet.remainingBounces = ONE_BOUNCE;
    commandBufferOf(world).addComponent(edgeBullet.root, ricochet);
    driver.step(SPAWN_AND_ACT_FRAMES);
    let bounced = false;
    bouncing.stream({read: {ricochet: Ricochet, velocity: Velocity, position: LocalPosition}}).forEach(({ricochet: candidate, velocity, position}) => {
        if (candidate.remainingBounces === NO_BOUNCES_LEFT && velocity.xUnitsPerSecond < 0 && position.x <= arena.halfWidthUnits) bounced = true;
    });
    expect(bounced, "a ricochet bullet bounces off the arena edge and spends its bounce");
    bouncing.dispose();
    driver.step(BULLET_CLEAR_FRAMES);

    const ship = driver.shipPosition();
    spawnAt(world, enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX), ship.x + HOMING_TARGET_OFFSET_UNITS, ship.y + HOMING_TARGET_OFFSET_UNITS);
    const homingBullet = spawnAt(world, config.weapon.bullet, ship.x, ship.y);
    homingBullet.rootComponent(Velocity).xUnitsPerSecond = TEST_BULLET_SPEED_UNITS_PER_SECOND;
    const homing = new Homing();
    homing.turnRadPerSecond = HOMING_TEST_TURN_RAD_PER_SECOND;
    homing.searchRadiusUnits = HOMING_TEST_SEARCH_UNITS;
    commandBufferOf(world).addComponent(homingBullet.root, homing);
    driver.step(HOMING_FRAMES);
    const turned = driver.bulletHeadings();
    expect(turned.length === ONE_BULLET && turned[FIRST_CHOICE] > 0, `a homing bullet turns toward the nearest enemy (heading ${turned.map(heading => heading.toFixed(MS_DECIMALS)).join(", ")} rad)`);
    clearField(driver);

    const swarmerPrefab = enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX);
    spawnAt(world, swarmerPrefab, sideX, shipY);
    spawnAt(world, swarmerPrefab, sideX + EXPLOSIVE_NEIGHBOUR_OFFSET_UNITS, shipY);
    driver.step();
    const first = enemyMatching(world, () => true);
    const killsBefore = state.kills, burstsBefore = audio.playsOf("burst.wav").length;
    if (first !== undefined) {
        const explosiveBullet = spawnAt(world, config.weapon.bullet, first.x, first.y);
        explosiveBullet.rootComponent(Bullet).remainingDamage = SWARMER_KILL_DAMAGE;
        const explosive = new Explosive();
        explosive.radiusUnits = EXPLOSIVE_TEST_RADIUS_UNITS;
        explosive.damage = EXPLOSIVE_TEST_DAMAGE;
        commandBufferOf(world).addComponent(explosiveBullet.root, explosive);
        driver.step(SPAWN_AND_ACT_FRAMES);
    }
    expect(first !== undefined && state.kills - killsBefore === TWO_KILLS && driver.enemyCount() === 0 && audio.playsOf("burst.wav").length > burstsBefore
        && driver.animationsOf(config.explosion.prefab).length > 0,
        `an explosive bullet's last hit bursts, killing its neighbour too, with the burst sound and explosion (${state.kills - killsBefore} kills)`);
    clearField(driver);
}

function checkDasher(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number, shipY: number): void {
    const dasherPrefab = enemyPrefabEndingWith(config, DASHER_PREFAB_SUFFIX);
    const windUpTint = world.resources.get(PrefabSpawner).templateOf(dasherPrefab).rootComponentDefaults(Dasher)?.windUpTint;
    spawnAt(world, dasherPrefab, sideX, shipY);
    const dashers = new EntityQuery(world, [Dasher, Sprite]);
    let flashed = false, phase: DasherPhase | undefined;
    const lunged = driver.runUntil(() => phase === DasherPhase.Lunging, () => driver.hold(NO_KEYS), () => {
        dashers.stream({read: {dasher: Dasher, sprite: Sprite}}).forEach(({dasher, sprite}) => {
            phase = dasher.phase;
            if (dasher.phase === DasherPhase.WindingUp && sprite.tint === windUpTint) flashed = true;
        });
    });
    expect(lunged && flashed, "a dasher drifts in, flashes while winding up, then lunges");
    dashers.dispose();
    clearField(driver);
}

function checkEnemyBehaviours(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog): void {
    const state = driver.state;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    state.lives = TEST_LIVES;
    driver.ship().invulnerableRemainingMs = 0;
    driver.hold(NO_KEYS);
    driver.step(BULLET_CLEAR_FRAMES);
    const ship = driver.shipPosition();
    const sideX = ship.x + BEHAVIOUR_OFFSET_UNITS, shipY = ship.y;
    checkSplitterAndSpitter(world, driver, config, audio, sideX, shipY);
    checkArmourAndNeedles(world, driver, config, sideX, shipY);
    checkDasher(world, driver, config, sideX, shipY);
    checkBulletAugments(world, driver, config, audio, sideX, shipY);
    expect(audio.loadedFiles().every(file => file !== UNMATCHED_CLIP) && ENEMY_SOUND_FILES.every(file => audio.loadedFiles().includes(file)),
        `the enemy shot and burst sounds load from their swarm sound files (${ENEMY_SOUND_FILES.join(", ")})`);
    state.lives = SAFE_LIVES;
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function isWhiteSilhouette(image: SpriteImage | undefined): boolean {
    if (image === undefined) return false;
    for (let i = 0; i < image.rgba.length; i += RGBA_BYTES_PER_PIXEL) {
        if (image.rgba[i + ALPHA_OFFSET] === TRANSPARENT_ALPHA) continue;
        if (image.rgba[i] !== WHITE_CHANNEL || image.rgba[i + 1] !== WHITE_CHANNEL || image.rgba[i + 2] !== WHITE_CHANNEL) return false;
    }
    return true;
}

function cameraOffset(world: DebugWorld): {x: number, y: number} | undefined {
    let offset: {x: number, y: number} | undefined;
    const query = new EntityQuery(world, [Camera, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        offset = {x: position.x, y: position.y};
    });
    query.dispose();
    return offset;
}

function popupTexts(world: DebugWorld): string[] {
    const texts: string[] = [];
    const query = new EntityQuery(world, [ScorePopup, TextSprite]);
    query.stream({read: {text: TextSprite}}).forEach(({text}) => {
        texts.push(text.image.join(""));
    });
    query.dispose();
    return texts;
}

function shootEnemyAt(world: DebugWorld, config: SwarmConfig, target: ShownEnemy, damage: number): void {
    spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = damage;
}

function killSwarmerBesideShip(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number): number {
    spawnAt(world, enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX), sideX, driver.shipPosition().y);
    driver.step();
    const swarmer = enemyMatching(world, () => true);
    if (swarmer === undefined) return NO_HIT_POINTS;
    const scoreBefore = driver.state.score;
    shootEnemyAt(world, config, swarmer, SWARMER_KILL_DAMAGE);
    driver.step(SPAWN_AND_ACT_FRAMES);
    return driver.state.score - scoreBefore;
}

function checkComboAndPopups(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string, sideX: number): void {
    const state = driver.state, feel = config.feel;
    const swarmerPoints = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX)).rootComponentDefaults(Enemy)?.points ?? NO_HIT_POINTS;
    state.combo = NO_COMBO;
    const firstGain = killSwarmerBesideShip(world, driver, config, sideX);
    expect(state.combo === ONE_KILL && firstGain === swarmerPoints, `a kill starts a combo of ${state.combo} and scores x1 (${firstGain} points)`);
    expect(driver.animationsOf(config.explosion.prefab).length > 0, "a kill shows the enemy explosion");

    const firstTierKills = feel.combo.tierKills[FIRST_TIER];
    state.combo = firstTierKills - ONE_KILL;
    const tierGain = killSwarmerBesideShip(world, driver, config, sideX);
    const tierMultiplier = comboMultiplierOf(firstTierKills, feel.combo);
    expect(tierMultiplier > ONE_KILL && tierGain === swarmerPoints * tierMultiplier,
        `kill ${firstTierKills} of a combo scores x${tierMultiplier} (${tierGain} points for a ${swarmerPoints}-point swarmer)`);
    driver.step();
    expect(popupTexts(world).some(text => text.includes(`x${tierMultiplier}`)), `the combo tier-up shows a popup (${popupTexts(world).join(" | ")})`);
    expect(screenText().includes(`x${tierMultiplier} COMBO ${state.combo}`), "the HUD shows the combo multiplier and count");
    expect(state.bestCombo >= firstTierKills, `the run remembers its best combo (${state.bestCombo})`);
    driver.step(Math.ceil(feel.combo.windowMs / FRAME_MS) + COMBO_LAPSE_EXTRA_FRAMES);
    expect(state.combo === NO_COMBO && state.bestCombo >= firstTierKills, `the combo resets after ${feel.combo.windowMs} ms without a kill, the best combo stays`);

    spawnAt(world, enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX), sideX, driver.shipPosition().y);
    driver.step();
    const brute = enemyMatching(world, enemy => enemy.hitPoints > MIN_HIT_DAMAGE);
    if (brute === undefined) {
        expect(false, "a brute spawned for the hit flash check");
    } else {
        const flashes = world.resources.getOrCreate(HitFlashes);
        const restImage = brute.sprite.image;
        shootEnemyAt(world, config, brute, MIN_HIT_DAMAGE);
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(flashes.entities.length > 0 && flashes.isFlashImage(brute.sprite.image) && isWhiteSilhouette(brute.sprite.image),
            `a non-lethal hit flashes the enemy white (${flashes.entities.length} flashing)`);
        driver.step(FLASH_FADE_FRAMES);
        expect(brute.sprite.image === restImage && brute.sprite.tint === brute.enemy.woundedTint, "the hit flash reverts to the sprite in its wounded tint");
        const moved = enemyMatching(world, enemy => enemy === brute.enemy) ?? brute;
        shootEnemyAt(world, config, moved, brute.enemy.hitPoints);
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(popupTexts(world).some(text => text.startsWith("+")), `a brute kill shows a score popup (${popupTexts(world).join(" | ")})`);
    }

    const effects = world.resources.getOrCreate(KillEffects);
    for (let i = 0; i < FLOODED_POPUPS; i++) effects.queuePopup(PopupAnchor.World, sideX, driver.shipPosition().y, POPUP_TEXT, TextColor.DEFAULT);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(popupTexts(world).length <= feel.popups.maxLive, `popups are capped at ${feel.popups.maxLive} (${popupTexts(world).length} live after queueing ${FLOODED_POPUPS})`);
}

function checkHitStopAndShake(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, feel = config.feel;
    const fullStepMs = Math.min(FRAME_MS, config.maxSimulationStepMs);
    bombAndStep(driver);
    driver.step();
    const slowedStepMs = simulationStepMs(world);
    expect(state.simulationTimeScale === feel.hitStop.timeScale && Math.abs(slowedStepMs - fullStepMs * feel.hitStop.timeScale) < POSITION_TOLERANCE_UNITS,
        `a bomb hit-stops the simulation (step ${slowedStepMs.toFixed(MS_DECIMALS)} ms instead of ${fullStepMs.toFixed(MS_DECIMALS)} ms)`);
    let shakenFrames = 0, cameraFollowedShake = true, wholeCells = true;
    for (let frame = 0; frame < SHAKE_SETTLE_FRAMES; frame++) {
        driver.step();
        if (state.shakeOffsetX !== NO_OFFSET || state.shakeOffsetY !== NO_OFFSET) shakenFrames++;
        if (!Number.isInteger(state.shakeOffsetX) || !Number.isInteger(state.shakeOffsetY)) wholeCells = false;
        const camera = cameraOffset(world);
        if (camera === undefined || camera.x !== state.shakeOffsetX || camera.y !== state.shakeOffsetY) cameraFollowedShake = false;
    }
    expect(shakenFrames > 0 && wholeCells && cameraFollowedShake, `a bomb shakes the camera in whole cells (${shakenFrames} frames shaken)`);
    const settledCamera = cameraOffset(world);
    expect(state.shakeOffsetX === NO_OFFSET && state.shakeOffsetY === NO_OFFSET && settledCamera?.x === NO_OFFSET && settledCamera?.y === NO_OFFSET,
        "the shake decays back to an unshaken camera");
    expect(state.simulationTimeScale === UNSCALED && simulationStepMs(world) === fullStepMs, "the hit-stop ends and the step returns to full speed");

    const spitterShot = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX)).rootComponentDefaults(Spitter)?.projectile;
    state.combo = feel.combo.tierKills[FIRST_TIER];
    driver.ship().invulnerableRemainingMs = 0;
    const livesBefore = state.lives;
    const ship = driver.shipPosition();
    spawnAt(world, spitterShot, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBefore - ONE_LIFE && state.combo === NO_COMBO, "losing a life breaks the combo");
    expect(state.hitStopRemainingMs > 0 || state.simulationTimeScale === feel.hitStop.timeScale, "losing a life hit-stops the simulation");

    state.lives = LAST_LIFE;
    driver.step();
    expect(screenText().includes(LAST_LIFE_TEXT), "the status line warns on the last life");
    state.lives = livesBefore;
    driver.step(HIT_STOP_SETTLE_FRAMES);
}

function checkNewEnemyBanner(driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    const newcomer = config.waves.enemies.find(enemy => enemy.firstWave > config.waves.firstWave && enemy.incoming !== "");
    const shownWave = state.wave;
    if (newcomer === undefined) {
        expect(false, "SwarmConfig introduces an enemy after the first wave");
        return;
    }
    state.wave = newcomer.firstWave;
    driver.step();
    expect(screenText().includes(`NEW: ${newcomer.name}`), `the wave ${newcomer.firstWave} banner introduces the ${newcomer.name}`);
    state.wave = shownWave;
    driver.step();
}

function checkGameFeel(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    state.lives = TEST_LIVES;
    driver.ship().invulnerableRemainingMs = 0;
    driver.hold(NO_KEYS);
    driver.step(HIT_STOP_SETTLE_FRAMES);
    const sideX = driver.shipPosition().x + BEHAVIOUR_OFFSET_UNITS;
    checkComboAndPopups(world, driver, config, screenText, sideX);
    checkHitStopAndShake(world, driver, config, screenText);
    checkNewEnemyBanner(driver, config, screenText);
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function checkGameOverSummary(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, augments = config.augments.list;
    const owned = augments.filter((_, index) => picksOf(state.augmentPicks, index) > NOT_PICKED);
    state.lives = LAST_LIFE;
    driver.ship().invulnerableRemainingMs = 0;
    const spitterShot = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX)).rootComponentDefaults(Spitter)?.projectile;
    const ship = driver.shipPosition();
    spawnAt(world, spitterShot, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const summary = screenText();
    const seconds = Math.floor(state.runTimeMs / MS_PER_SECOND);
    expect(phaseOf(state) === SwarmPhase.GameOver && summary.includes(`BEST COMBO ${state.bestCombo}`) && summary.includes(`KILLS ${state.kills}`)
        && summary.includes(`TIME ${Math.floor(seconds / SECONDS_PER_MINUTE)}:`),
        `the game over summary shows score, wave, kills, best combo ${state.bestCombo} and run time`);
    const shipName = shipModelAt(config, driver.ship().model).name, difficultyName = difficultyAt(config, state.difficulty).name;
    expect(summary.includes(`SHIP ${shipName}   DIFFICULTY ${difficultyName}`), `the game over summary names the ship and difficulty (${shipName}, ${difficultyName})`);
    expect(owned.length > 0 && owned.every(augment => summary.includes(`${augment.name} x${picksOf(state.augmentPicks, augments.indexOf(augment))}`)),
        `the game over summary lists the augments taken (${owned.map(augment => augment.name).join(", ")})`);
    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
}

function phaseOf(state: SwarmState): SwarmPhase {
    return state.phase;
}

interface ShownBoss {
    readonly entity: Entity;
    readonly boss: Boss;
    readonly enemy: Enemy;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

function liveBosses(world: DebugWorld): ShownBoss[] {
    const found: ShownBoss[] = [];
    const query = new EntityQuery(world, [Boss, Enemy, Sprite, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {boss: Boss, enemy: Enemy, sprite: Sprite}}, {includeEntity: true}).forEach(({entity, boss, enemy, sprite, position}) => {
        if (enemy.hitPoints > 0) found.push({entity, boss, enemy, sprite, x: position.x, y: position.y});
    });
    query.dispose();
    return found;
}

function juggernautOf(world: DebugWorld): Juggernaut | undefined {
    let found: Juggernaut | undefined;
    const query = new EntityQuery(world, [Juggernaut]);
    query.stream({write: {juggernaut: Juggernaut}}).forEach(({juggernaut}) => {
        found = juggernaut;
    });
    query.dispose();
    return found;
}

function moveBossTo(world: DebugWorld, entity: Entity, x: number, y: number): void {
    const query = new EntityQuery(world, [Boss, LocalPosition]);
    query.stream({write: {position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
    });
    query.dispose();
}

function countOf(world: DebugWorld, type: ComponentCtor<Component>): number {
    const query = new EntityQuery(world, [type]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function destroyEnemies(world: DebugWorld, spareBosses: boolean): void {
    const buffer = commandBufferOf(world);
    const enemies = spareBosses ? new EntityQuery(world, [Enemy], [Boss]) : new EntityQuery(world, [Enemy]);
    enemies.stream({read: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    enemies.dispose();
    const shots = new EntityQuery(world, [EnemyShot]);
    shots.stream({read: {shot: EnemyShot}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    shots.dispose();
}

function clearAroundBoss(world: DebugWorld, driver: SwarmDriver): void {
    destroyEnemies(world, SPARE_BOSSES);
    driver.step();
}

function enemyShotHeadings(world: DebugWorld): number[] {
    const headings: number[] = [];
    const query = new EntityQuery(world, [EnemyShot, Velocity]);
    query.stream({read: {velocity: Velocity}}).forEach(({velocity}) => headings.push(Math.atan2(velocity.yUnitsPerSecond, velocity.xUnitsPerSecond)));
    query.dispose();
    return headings;
}

function largestGapRad(headings: readonly number[]): number {
    const sorted = [...headings].sort((a, b) => a - b);
    let largest = sorted.length > 0 ? sorted[0] + FULL_TURN_RAD - sorted[sorted.length - 1] : FULL_TURN_RAD;
    for (let i = 1; i < sorted.length; i++) largest = Math.max(largest, sorted[i] - sorted[i - 1]);
    return largest;
}

function firstWaveOf(config: SwarmConfig, kind: BossKind): number {
    return (config.bosses.order.indexOf(kind) + FIRST_CHOICE_NUMBER) * config.bosses.everyWaves;
}

function bossRadiusOf(world: DebugWorld, stats: BossStats): number {
    if (stats.prefab === undefined) throw new Error(`${stats.name} has no prefab`);
    return world.resources.get(PrefabSpawner).templateOf(stats.prefab).rootComponentDefaults(SphereCollider)?.radiusUnits ?? NO_OFFSET;
}

function killBoss(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, entity: Entity): void {
    clearAroundBoss(world, driver);
    const target = liveBosses(world).find(shown => shown.entity === entity);
    if (target === undefined) return;
    target.enemy.hitPoints = ONE_HIT_POINT;
    spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = target.enemy.armour + ONE_HIT_POINT;
    driver.step(SPAWN_AND_ACT_FRAMES);
}

function awaitBossWave(world: DebugWorld, driver: SwarmDriver, wave: number, bodies: number): ShownBoss[] {
    driver.state.wave = wave;
    driver.state.lives = SAFE_LIVES;
    driver.runUntil(() => liveBosses(world).length >= bodies, () => driver.hold(NO_KEYS));
    driver.step(SPAWN_AND_ACT_FRAMES);
    return liveBosses(world);
}

function pickBonusAugment(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, bossName: string, wave: number, rerollsBefore: number): void {
    const state = driver.state;
    destroyEnemies(world, INCLUDING_BOSSES);
    const offered = driver.runUntil(() => state.phase === SwarmPhase.Choosing, () => driver.hold(NO_KEYS));
    const onCadence = scheduledPickAfter(config.augments, wave);
    const expectedQueued = config.bosses.bonusAugmentPicks + (onCadence ? ONE_PICK : NOT_PICKED) - ONE_PICK;
    expect(offered && state.augmentChoices.length === config.augments.choices && state.augmentOffersQueued === expectedQueued,
        `clearing boss wave ${wave} offers ${expectedQueued + ONE_PICK} augment pick(s): the ${bossName} bonus${onCadence ? " plus the regular pick" : ", off the regular cadence"}`);
    expect(state.rerolls === rerollsBefore + config.augments.rerollsPerBossKill,
        `killing the ${bossName} earns ${config.augments.rerollsPerBossKill} reroll (${rerollsBefore} -> ${state.rerolls})`);
    for (let pick = 0; pick < expectedQueued; pick++) {
        driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
        driver.step();
        expect(phaseOf(state) === SwarmPhase.Choosing && state.augmentChoices.length > 0, `pick ${pick + FIRST_CHOICE_NUMBER} of wave ${wave} moves on to the next queued offer`);
    }
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    expect(phaseOf(state) === SwarmPhase.Playing && state.augmentOffersQueued === NOT_PICKED, `the last pick of wave ${wave} resumes play (${state.phase})`);
}

function checkHiveQueen(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, screenText: () => string): void {
    const state = driver.state, bosses = config.bosses, queenConfig = bosses.hiveQueen, stats = queenConfig.stats;
    const wave = firstWaveOf(config, BossKind.HiveQueen);
    const warningsBefore = audio.playsOf("bossWarning.wav").length;
    state.wave = wave;
    driver.step();
    expect(wave === bosses.everyWaves && bossKindAt(bosses, wave) === BossKind.HiveQueen && screenText().includes(stats.name) && screenText().includes(stats.warning),
        `the wave ${wave} banner names the ${stats.name} and warns "${stats.warning}"`);
    const shown = awaitBossWave(world, driver, wave, ONE_BOSS);
    const queen = shown[0];
    if (queen === undefined) {
        expect(false, `wave ${wave} spawns the ${stats.name}`);
        return;
    }
    expect(shown.length === ONE_BOSS && queen.boss.kind === BossKind.HiveQueen && queen.enemy.hitPoints === bossHitPointsAt(stats, FIRST_CYCLE) && state.waveEnemyTarget === NO_ENEMIES,
        `wave ${wave} spawns one ${stats.name} with ${queen.enemy.hitPoints} hit points instead of the swarm`);
    expect(audio.playsOf("bossWarning.wav").length > warningsBefore, "the boss wave starts with the boss warning sound");
    checkBossIntro(world, driver, config, audio, stats);
    const bar = bossBarText(config.hud.bossBar, queen.enemy.hitPoints, queen.boss.maxHitPoints, stats.name);
    expect(screenText().includes(bar), `the HUD draws the boss HP bar (${bar})`);

    clearAroundBoss(world, driver);
    const brooded = driver.runUntil(() => countOf(world, Scatter) >= queenConfig.broodCount, () => driver.hold(NO_KEYS));
    expect(brooded, `the ${stats.name} bursts ${queenConfig.broodCount} swarmers from her body`);

    clearAroundBoss(world, driver);
    const ship = driver.shipPosition(), livesBeforeContact = state.lives;
    driver.ship().invulnerableRemainingMs = 0;
    moveBossTo(world, queen.entity, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeContact - ONE_LIFE && liveBosses(world).length === ONE_BOSS, "touching a boss costs a life and leaves the boss standing");

    moveBossTo(world, queen.entity, ship.x + BOMB_TEST_OFFSET_UNITS, ship.y);
    driver.step();
    const beforeBomb = queen.enemy.hitPoints;
    bombAndStep(driver);
    expect(queen.enemy.hitPoints === beforeBomb - bosses.bombDamage && liveBosses(world).length === ONE_BOSS,
        `a bomb takes ${bosses.bombDamage} hit points off a boss instead of killing it (${beforeBomb} -> ${queen.enemy.hitPoints})`);

    const beforeNeedle = queen.enemy.hitPoints;
    const needleBullet = spawnAt(world, config.weapon.needleBullet, ship.x + BOMB_TEST_OFFSET_UNITS, ship.y);
    needleBullet.rootComponent(Bullet).remainingDamage = NEEDLE_TEST_DAMAGE;
    const needle = new Needle();
    needle.damageLossPerHit = NEEDLE_TEST_LOSS_PER_HIT;
    commandBufferOf(world).addComponent(needleBullet.root, needle);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const afterNeedleHit = queen.enemy.hitPoints;
    driver.step(NEEDLE_LINGER_FRAMES);
    expect(afterNeedleHit < beforeNeedle && queen.enemy.hitPoints === afterNeedleHit,
        `a needle lingering in a boss hits it once (${beforeNeedle} -> ${afterNeedleHit} -> ${queen.enemy.hitPoints})`);

    queen.enemy.hitPoints = Math.floor(queen.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(queen.boss.phase === BossPhase.Second && queen.enemy.woundedTint === stats.phaseTwoTint && queen.sprite.tint === stats.phaseTwoTint,
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% hit points the ${stats.name} enters phase two and changes tint`);
    clearAroundBoss(world, driver);
    const ringShots = queenConfig.ringShots - queenConfig.ringGapShots, spacingRad = FULL_TURN_RAD / queenConfig.ringShots;
    const ringed = driver.runUntil(() => countOf(world, EnemyShot) > 0, () => driver.hold(NO_KEYS));
    const headings = enemyShotHeadings(world);
    expect(ringed && headings.length === ringShots && largestGapRad(headings) > spacingRad * queenConfig.ringGapShots,
        `in phase two the ${stats.name} fires a ring of ${ringShots} shots with a gap (${headings.length} shots, widest gap ${largestGapRad(headings).toFixed(UNIT_DECIMALS)} rad)`);

    const killsBefore = state.kills, scoreBefore = state.score, defeatsBefore = audio.playsOf("bossDefeated.wav").length, rerollsBefore = state.rerolls;
    killBoss(world, driver, config, queen.entity);
    expect(liveBosses(world).length === NO_BOSSES && state.kills === killsBefore + ONE_KILL_REWARD && state.score - scoreBefore >= stats.points,
        `killing the ${stats.name} scores at least ${stats.points} (${state.score - scoreBefore})`);
    expect(countOf(world, ExplosionChain) === ONE_BOSS && audio.playsOf("bossDefeated.wav").length > defeatsBefore
        && state.shakeAmplitudeUnits >= bosses.defeat.shake.amplitudeUnits && state.hitStopRemainingMs > 0,
        "a boss goes down with an explosion chain, a big shake, hit-stop and its defeat sound");
    let mostExplosions = 0;
    const chainDone = driver.runUntil(() => countOf(world, ExplosionChain) === 0, () => driver.hold(NO_KEYS), () => {
        mostExplosions = Math.max(mostExplosions, driver.animationsOf(config.explosion.prefab).length);
    });
    expect(chainDone && mostExplosions >= MIN_CHAINED_EXPLOSIONS, `the explosion chain overlaps explosions over about a second (up to ${mostExplosions} at once)`);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

function checkBossIntro(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, stats: BossStats): void {
    const intro = config.hud.bossIntro, state = driver.state;
    const introText = hudNodeText(world, hud => hud.bossIntro), border = arenaBorderBox(world);
    expect(introText !== undefined && introText.includes(stats.name) && audio.playsOf("bossIntro.wav").length === ONE_PLAY,
        `the ${stats.name} arrives with a boss intro banner naming her and one intro warning (${JSON.stringify(introText)})`);
    expect(border !== undefined && border.borderColor !== config.hud.arenaBorder.color, "the arena border flashes as the boss arrives");
    const runTimeBefore = state.runTimeMs;
    driver.step(Math.ceil(intro.shownMs / FRAME_MS) + EXTRA_FRAME);
    expect(hudNodeText(world, hud => hud.bossIntro) === undefined && state.runTimeMs > runTimeBefore && state.phase === SwarmPhase.Playing && !state.paused,
        `the intro banner hides after ${intro.shownMs} ms while the fight runs on (${(state.runTimeMs - runTimeBefore).toFixed(MS_DECIMALS)} ms of play)`);
    expect(audio.playsOf("bossIntro.wav").length === ONE_PLAY, "the intro warning plays once per boss arrival");
}

function forceChargeRight(world: DebugWorld, juggernaut: Juggernaut, entity: Entity, x: number, chargeMs: number): void {
    moveBossTo(world, entity, x, NO_OFFSET);
    juggernaut.action = JuggernautAction.Charging;
    juggernaut.chargeX = RIGHTWARD_X;
    juggernaut.chargeY = LEVEL_Y;
    juggernaut.actionRemainingMs = chargeMs;
}

function checkJuggernaut(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const juggernautConfig = config.bosses.juggernaut, stats = juggernautConfig.stats;
    const wave = firstWaveOf(config, BossKind.Juggernaut);
    const boss = awaitBossWave(world, driver, wave, ONE_BOSS)[0], juggernaut = juggernautOf(world);
    if (boss === undefined || juggernaut === undefined) {
        expect(false, `wave ${wave} spawns the ${stats.name}`);
        return;
    }
    const hitPointsScale = bossHitPointsScaleOf(world.resources.get(SwarmArena), stats);
    expect(boss.boss.kind === BossKind.Juggernaut && boss.enemy.armour === stats.armour && boss.enemy.hitPoints === Math.round(bossHitPointsAt(stats, FIRST_CYCLE) * hitPointsScale),
        `wave ${wave} spawns the ${stats.name} with armour ${boss.enemy.armour} and ${boss.enemy.hitPoints} hit points (x${hitPointsScale.toFixed(UNIT_DECIMALS)} for the arena)`);
    let telegraphFlashed = false, charged = false;
    const opened = driver.runUntil(() => juggernaut.action === JuggernautAction.Recovering, () => driver.hold(NO_KEYS), () => {
        if (juggernaut.action === JuggernautAction.Telegraphing && boss.sprite.tint === juggernautConfig.telegraphTint) telegraphFlashed = true;
        if (juggernaut.action === JuggernautAction.Charging) charged = true;
    });
    expect(opened && telegraphFlashed && charged && boss.enemy.damageTakenMultiplier === juggernautConfig.weakPointDamageMultiplier,
        `the ${stats.name} flashes while it telegraphs, charges, then opens its weak point`);

    clearAroundBoss(world, driver);
    const weak = liveBosses(world)[0] ?? boss, beforeWeakHit = boss.enemy.hitPoints;
    spawnAt(world, config.weapon.bullet, weak.x, weak.y).rootComponent(Bullet).remainingDamage = stats.armour + ONE_DAMAGE_THROUGH_ARMOUR;
    driver.step(SPAWN_AND_ACT_FRAMES);
    const weakDamage = beforeWeakHit - boss.enemy.hitPoints;
    expect(weakDamage === ONE_DAMAGE_THROUGH_ARMOUR * juggernautConfig.weakPointDamageMultiplier,
        `a ${stats.armour + ONE_DAMAGE_THROUGH_ARMOUR}-damage bullet deals ${weakDamage} through armour ${stats.armour} at the weak point`);
    driver.runUntil(() => juggernaut.action === JuggernautAction.Advancing, () => driver.hold(NO_KEYS));
    clearAroundBoss(world, driver);
    const armoured = liveBosses(world)[0] ?? boss, beforeArmouredHit = boss.enemy.hitPoints;
    spawnAt(world, config.weapon.bullet, armoured.x, armoured.y).rootComponent(Bullet).remainingDamage = stats.armour + ONE_DAMAGE_THROUGH_ARMOUR;
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(beforeArmouredHit - boss.enemy.hitPoints === ONE_DAMAGE_THROUGH_ARMOUR && boss.enemy.damageTakenMultiplier === UNSCALED,
        `outside the weak point the same bullet deals ${beforeArmouredHit - boss.enemy.hitPoints}`);

    const limitX = arenaLimitOf(world.resources.get(SwarmArena).halfWidthUnits, bossRadiusOf(world, stats));
    forceChargeRight(world, juggernaut, boss.entity, limitX - WALL_INSET_UNITS, juggernautConfig.chargeMs);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const stopped = liveBosses(world)[0];
    expect(juggernaut.action === JuggernautAction.Recovering && stopped !== undefined && stopped.x <= limitX + POSITION_TOLERANCE_UNITS,
        `in phase one a charge into the wall stops there (x ${stopped?.x.toFixed(UNIT_DECIMALS)}, limit ${limitX.toFixed(UNIT_DECIMALS)})`);
    boss.enemy.hitPoints = Math.floor(boss.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(boss.boss.phase === BossPhase.Second && boss.enemy.woundedTint === stats.phaseTwoTint,
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% hit points the ${stats.name} enters phase two and changes tint`);
    forceChargeRight(world, juggernaut, boss.entity, limitX - WALL_INSET_UNITS, juggernautConfig.chargeMs);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const bounced = liveBosses(world)[0];
    expect(juggernaut.action === JuggernautAction.Charging && juggernaut.chargeX < 0 && bounced !== undefined && bounced.x <= limitX + POSITION_TOLERANCE_UNITS,
        `in phase two the ${stats.name}'s charge bounces off the wall and keeps going`);
    const rerollsBefore = driver.state.rerolls;
    killBoss(world, driver, config, boss.entity);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

function checkTwinLancers(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const lancersConfig = config.bosses.twinLancers, stats = lancersConfig.stats;
    const wave = firstWaveOf(config, BossKind.TwinLancers);
    const bodies = awaitBossWave(world, driver, wave, TWIN_LANCER_BODIES);
    const hitPoints = bossHitPointsAt(stats, FIRST_CYCLE);
    expect(bodies.length === TWIN_LANCER_BODIES && bodies.every(body => body.boss.kind === BossKind.TwinLancers && body.enemy.hitPoints === hitPoints
        && body.boss.maxHitPoints === hitPoints * TWIN_LANCER_BODIES),
        `wave ${wave} spawns ${TWIN_LANCER_BODIES} ${stats.name} bodies of ${hitPoints} hit points each`);
    const anglesBefore = bodies.map(body => Math.atan2(body.y, body.x));
    driver.step(ORBIT_FRAMES);
    const anglesAfter = liveBosses(world).map(body => Math.atan2(body.y, body.x));
    expect(anglesAfter.length === TWIN_LANCER_BODIES && anglesAfter.every((angle, index) => Math.abs(angle - anglesBefore[index]) > ANGLE_TOLERANCE_RAD),
        `the ${stats.name} circle the arena centre`);
    clearAroundBoss(world, driver);
    const volleyed = driver.runUntil(() => countOf(world, EnemyShot) >= lancersConfig.volleyShots, () => driver.hold(NO_KEYS));
    expect(volleyed, `the ${stats.name} fire ${lancersConfig.volleyShots}-shot volleys at the nearest ship`);

    for (const body of bodies) body.enemy.hitPoints = Math.floor(hitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(bodies.every(body => body.boss.phase === BossPhase.Second && body.enemy.woundedTint === stats.phaseTwoTint),
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% of their shared hit points both ${stats.name} enter phase two and change tint`);
    const rerollsBefore = driver.state.rerolls;
    killBoss(world, driver, config, bodies[0].entity);
    driver.step();
    const survivors = liveBosses(world);
    expect(survivors.length === ONE_BOSS && survivors[0].boss.enraged && survivors[0].enemy.woundedTint === lancersConfig.enragedTint,
        `killing one of the ${stats.name} enrages the other`);
    if (survivors[0] !== undefined) killBoss(world, driver, config, survivors[0].entity);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

function checkBosses(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, screenText: () => string): void {
    driver.hold(NO_KEYS);
    driver.state.lives = SAFE_LIVES;
    checkHiveQueen(world, driver, config, audio, screenText);
    checkJuggernaut(world, driver, config);
    checkTwinLancers(world, driver, config);
    expect(audio.loadedFiles().every(file => file !== UNMATCHED_CLIP) && BOSS_SOUND_FILES.every(file => audio.loadedFiles().includes(file)),
        `the boss warning and defeat sounds load from their swarm sound files (${BOSS_SOUND_FILES.join(", ")})`);
}

function stepTimesMs(world: DebugWorld, afterStep: () => void): number[] {
    const times: number[] = [];
    for (let frame = 0; frame < PERF_MEASURED_FRAMES; frame++) {
        const started = performance.now();
        world.step(FRAME_MS);
        times.push(performance.now() - started);
        afterStep();
    }
    return times;
}

function describeStepTimes(times: readonly number[], budgetMs: number): string {
    const mean = times.reduce((sum, value) => sum + value, 0) / times.length;
    return `step median ${median(times).toFixed(MS_DECIMALS)} ms, mean ${mean.toFixed(MS_DECIMALS)} ms, max ${Math.max(...times).toFixed(MS_DECIMALS)} ms (budget ${budgetMs} ms)`;
}

function sampleBossWave(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, afterStep: () => void): void {
    const bosses = config.bosses, stats = bosses.hiveQueen.stats;
    const wave = firstWaveOf(config, BossKind.HiveQueen) + bosses.order.length * bosses.everyWaves;
    const queen = awaitBossWave(world, driver, wave, ONE_BOSS)[0];
    const returnHitPoints = bossHitPointsAt(stats, SECOND_CYCLE);
    expect(queen !== undefined && queen.boss.kind === BossKind.HiveQueen && queen.enemy.hitPoints === returnHitPoints && returnHitPoints > stats.hitPoints,
        `the ${stats.name} returns on wave ${wave} with more hit points (${queen?.enemy.hitPoints}, first ${stats.hitPoints})`);
    if (queen === undefined) return;
    queen.enemy.hitPoints = Math.floor(queen.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.hold([Key.Right, Key.Up]);
    driver.step(BOSS_PERF_WARMUP_FRAMES);
    const times = stepTimesMs(world, afterStep);
    const medianMs = median(times);
    log(`boss wave ${wave}: ${stats.name} in phase ${queen.boss.phase}, ${driver.enemyCount()} enemies, ${countOf(world, EnemyShot)} enemy shots, ${world.enabledEntityCount} entities; `
        + describeStepTimes(times, BOSS_WAVE_STEP_BUDGET_MS));
    expect(medianMs < BOSS_WAVE_STEP_BUDGET_MS, `a boss wave ${wave} step stays under ${BOSS_WAVE_STEP_BUDGET_MS} ms (median ${medianMs.toFixed(MS_DECIMALS)} ms)`);
    driver.hold(NO_KEYS);
}

function prepareSwarmWithoutBosses(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    destroyEnemies(world, INCLUDING_BOSSES);
    pinSwarmPerfLoad(config);
    driver.state.augmentPicks = [];
    driver.state.intermissionRemainingMs = config.waves.intermissionMs;
}

function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * HALF)];
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)});
}

function positionsOf(world: DebugWorld, type: ComponentCtor<Component>): string[] {
    const positions: string[] = [];
    const query = new EntityQuery(world, [type, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => positions.push(`${position.x},${position.y}`));
    query.dispose();
    return positions.sort();
}

function simulationSnapshot(world: DebugWorld, driver: SwarmDriver): string {
    const state = driver.state, ship = driver.ship();
    return JSON.stringify({
        enemies: positionsOf(world, Enemy), bullets: positionsOf(world, Bullet), sparks: positionsOf(world, Spark),
        intermissionRemainingMs: state.intermissionRemainingMs, spawnBudget: state.spawnBudget, waveEnemiesSpawned: state.waveEnemiesSpawned,
        runTimeMs: state.runTimeMs, comboRemainingMs: state.comboRemainingMs, shipX: ship.xUnits, shipY: ship.yUnits,
        fireCooldownMs: ship.fireCooldownMs, invulnerableRemainingMs: ship.invulnerableRemainingMs,
    });
}

function pauseMenuOpen(world: DebugWorld): boolean {
    return countOf(world, SwarmPauseMenu) > NO_ENEMIES;
}

function settingsMenuOpen(world: DebugWorld): boolean {
    return countOf(world, SwarmSettingsMenu) > NO_ENEMIES;
}

function focusedPauseAction(world: DebugWorld): SwarmPauseAction | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (!world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<SwarmPauseButton>(focused, SwarmPauseButton)?.action;
}

function choosePauseAction(world: DebugWorld, driver: SwarmDriver, action: SwarmPauseAction): boolean {
    for (let press = 0; press < PAUSE_BUTTON_COUNT && focusedPauseAction(world) !== action; press++) {
        driver.tap(Key.Down);
        driver.step();
    }
    const focused = focusedPauseAction(world) === action;
    driver.tap(Key.Enter);
    driver.step();
    return focused;
}

function openPauseMenu(driver: SwarmDriver): void {
    driver.tap(Key.Escape);
    driver.step(SETTLE_FRAMES);
}

function shipPreviewImage(world: DebugWorld): SpriteImage | undefined {
    const query = new EntityQuery(world, [SwarmHud]);
    const preview = query.tryGetSingleton({hud: SwarmHud})?.hud.shipPreview;
    query.dispose();
    return preview === undefined ? undefined : world.entityManager.getComponent<UiImage>(preview, UiImage)?.image;
}

function enlargedPreviewOf(world: DebugWorld, config: SwarmConfig, model: ShipModel): SpriteImage | undefined {
    const sprite = model.sprite;
    return sprite === undefined ? undefined : world.resources.getOrCreate(ShipPreviewImages).enlargedOf(sprite, config.hud.title.shipPreviewScale);
}

function shipSpriteImage(world: DebugWorld): SpriteImage | undefined {
    const query = new EntityQuery(world, [Ship, Sprite]);
    const image = query.tryGetSingleton({sprite: Sprite})?.sprite.image;
    query.dispose();
    return image;
}

function activeScenePath(world: DebugWorld): string | undefined {
    return world.resources.get(SceneLoader).active()?.path;
}

async function startRunFromTitle(driver: SwarmDriver): Promise<void> {
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.step(RESTART_FRAMES);
}

async function quitToTitle(world: DebugWorld, driver: SwarmDriver): Promise<boolean> {
    driver.hold(NO_KEYS);
    openPauseMenu(driver);
    const chosen = choosePauseAction(world, driver, SwarmPauseAction.QuitToTitle);
    for (let frame = 0; frame < MAX_SCENE_FRAMES && !(driver.state.phase === SwarmPhase.Title && activeScenePath(world) === TITLE_SCENE_FILE); frame++) {
        await pendingWorkSettled();
        driver.step();
    }
    driver.step(SETTLE_FRAMES);
    return chosen && driver.state.phase === SwarmPhase.Title && activeScenePath(world) === TITLE_SCENE_FILE;
}

function checkTitleSelection(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const options = world.resources.get(SwarmRunOptions), models = config.shipModels, difficulties = config.difficulties;
    const lastModel = models.length - 1;
    const shows = (model: number, difficulty: number) => options.ship === model && options.difficulty === difficulty
        && screenText().includes(`< ${models[model].name} >`) && screenText().includes(models[model].description) && screenText().includes(shipStatsText(config, models[model]))
        && screenText().includes(`< ${difficulties[difficulty].name} >`) && shipPreviewImage(world) === enlargedPreviewOf(world, config, models[model]);
    expect(models.length === SHIP_MODEL_COUNT && difficulties.length === DIFFICULTY_COUNT && shows(FIRST_SHIP_MODEL, NORMAL_DIFFICULTY),
        `the title screen shows the ${models[FIRST_SHIP_MODEL].name} with its enlarged sprite, stat bars and description, and ${difficulties[NORMAL_DIFFICULTY].name} difficulty`);
    const preview = shipPreviewImage(world), sprite = models[FIRST_SHIP_MODEL].sprite, scale = config.hud.title.shipPreviewScale;
    expect(preview !== undefined && sprite !== undefined && scale > UNSCALED && preview.sizeX === sprite.sizeX * scale && preview.sizeY === sprite.sizeY * scale,
        `the ship preview is the ship sprite enlarged ${scale} times (${preview?.sizeX}x${preview?.sizeY} from ${sprite?.sizeX}x${sprite?.sizeY})`);
    const distinctStats = new Set(models.map(model => shipStatsText(config, model)));
    expect(distinctStats.size === models.length, `each ship shows its own stat bars (${[...distinctStats].join(" | ")})`);
    driver.tap(Key.D);
    driver.step();
    expect(shows(SECOND_SHIP_MODEL, NORMAL_DIFFICULTY), `D selects the ${models[SECOND_SHIP_MODEL].name} and shows its sprite`);
    driver.tap(Key.Left);
    driver.step();
    driver.tap(Key.A);
    driver.step();
    expect(shows(lastModel, NORMAL_DIFFICULTY), `Left then A cycle back past the first ship to the ${models[lastModel].name}`);
    driver.tap(Key.Right);
    driver.step();
    driver.tap(Key.S);
    driver.step();
    expect(shows(FIRST_SHIP_MODEL, HARD_DIFFICULTY), `Right wraps to the ${models[FIRST_SHIP_MODEL].name} and S selects ${difficulties[HARD_DIFFICULTY].name}`);
    driver.tap(Key.W);
    driver.step();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadRight);
    driver.step();
    driver.tapPad(GamepadButton.DPadDown);
    driver.step();
    expect(shows(SECOND_SHIP_MODEL, HARD_DIFFICULTY), "the pad's d-pad cycles the ship and the difficulty too");
    driver.tapPad(GamepadButton.DPadLeft);
    driver.step();
    driver.tapPad(GamepadButton.DPadUp);
    driver.step();
    expect(shows(FIRST_SHIP_MODEL, NORMAL_DIFFICULTY), "the d-pad steps back to the default ship and difficulty");
}

function hudRootEnabled(world: DebugWorld): boolean {
    const query = new EntityQuery(world, [SwarmHud]);
    const hud = query.tryGetSingleton({hud: SwarmHud})?.hud.hud;
    query.dispose();
    return hud !== undefined && world.entityManager.isEnabled(hud);
}

function hudNodeText(world: DebugWorld, pick: (hud: SwarmHud) => Entity): string | undefined {
    const query = new EntityQuery(world, [SwarmHud]);
    const hud = query.tryGetSingleton({hud: SwarmHud})?.hud;
    query.dispose();
    if (hud === undefined) return undefined;
    const node = pick(hud as SwarmHud);
    return world.entityManager.isEnabled(node) ? world.entityManager.getComponent<UiText>(node, UiText)?.text : undefined;
}

function arenaBorderBox(world: DebugWorld): UiBox | undefined {
    const frames = new EntityQuery(world, [SwarmArenaFrame]);
    const frame = frames.tryGetSingleton({frame: SwarmArenaFrame})?.frame;
    frames.dispose();
    return frame === undefined ? undefined : world.entityManager.getComponent<UiBox>(frame.border, UiBox);
}

function checkHeartbeat(driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog): void {
    const state = driver.state, before = audio.playsOf("heartbeat.wav").length;
    driver.ship().invulnerableRemainingMs = HEARTBEAT_CHECK_INVULNERABLE_MS;
    state.lives = LAST_LIFE;
    driver.step();
    const beats = audio.playsOf("heartbeat.wav").slice(before);
    expect(beats.length === ONE_PLAY && beats[0].loop && !audio.isStopped(beats[0].voice) && closeTo(beats[0].gain, config.audioCues.heartbeatVolume),
        `the last life starts one looping heartbeat at volume ${config.audioCues.heartbeatVolume} (${beats.length} plays)`);
    driver.step(SETTLE_FRAMES);
    expect(audio.playsOf("heartbeat.wav").length === before + ONE_PLAY && !audio.isStopped(beats[0]?.voice ?? NO_PLAYS), "the heartbeat keeps looping without restarting");
    state.lives = SECOND_TO_LAST_LIFE;
    driver.step();
    expect(beats.length === ONE_PLAY && audio.isStopped(beats[0].voice), "leaving the last life stops the heartbeat");
    driver.ship().invulnerableRemainingMs = NOT_INVULNERABLE_MS;
}

function checkPauseFreezes(world: DebugWorld, driver: SwarmDriver, platform: MemoryPlatform, screenText: () => string): string {
    const state = driver.state;
    state.lives = SAFE_LIVES;
    driver.runUntil(() => driver.enemyCount() >= MIN_PAUSE_ENEMIES, () => driver.hold(NO_KEYS));
    driver.hold([Key.Right]);
    driver.step(FIRE_FRAMES);
    const moving = simulationSnapshot(world, driver);
    driver.step();
    expect(simulationSnapshot(world, driver) !== moving && driver.bulletCount() > 0, `the swarm moves and the ship fires before the pause (${driver.enemyCount()} enemies, ${driver.bulletCount()} bullets)`);
    driver.tap(Key.Escape);
    driver.step();
    const frozen = simulationSnapshot(world, driver), bullets = driver.bulletCount();
    driver.step(PAUSE_FREEZE_FRAMES);
    expect(pauseMenuOpen(world) && state.paused && simulationSnapshot(world, driver) === frozen && driver.bulletCount() === bullets && platform.quitCount === 0,
        `Esc opens the pause menu instead of quitting and freezes enemies, bullets and timers for ${PAUSE_FREEZE_FRAMES} frames while fire stays held`);
    expect(screenText().includes(PAUSE_TITLE) && screenText().includes(`WAVE ${state.wave}`) && focusedPauseAction(world) === SwarmPauseAction.Resume,
        "the paused HUD keeps drawing under the menu, with RESUME focused");
    driver.hold(NO_KEYS);
    return frozen;
}

function checkSettingsFromPause(world: DebugWorld, driver: SwarmDriver, frozen: string): void {
    const state = driver.state;
    const chosen = choosePauseAction(world, driver, SwarmPauseAction.Settings);
    driver.step(SETTLE_FRAMES);
    expect(chosen && settingsMenuOpen(world) && !pauseMenuOpen(world) && state.paused && simulationSnapshot(world, driver) === frozen,
        "SETTINGS in the pause menu swaps it for the settings menu and the game stays frozen");
    driver.tap(Key.Escape);
    driver.step(MENU_SWAP_FRAMES);
    expect(!settingsMenuOpen(world) && pauseMenuOpen(world) && focusedPauseAction(world) === SwarmPauseAction.Settings && state.paused && simulationSnapshot(world, driver) === frozen,
        `Esc closes the settings and returns to the pause menu with SETTINGS focused (${focusedPauseAction(world)})`);
}

function checkResume(world: DebugWorld, driver: SwarmDriver): void {
    const state = driver.state;
    driver.tap(Key.Escape);
    driver.step();
    const resumed = simulationSnapshot(world, driver);
    driver.step(RESUME_FRAMES);
    expect(!pauseMenuOpen(world) && !state.paused && simulationSnapshot(world, driver) !== resumed, "Esc in the pause menu resumes and the swarm moves again");
}

function checkPadPause(world: DebugWorld, driver: SwarmDriver): void {
    const state = driver.state;
    driver.tapPad(GamepadButton.Start);
    driver.step(SETTLE_FRAMES);
    const frozen = simulationSnapshot(world, driver);
    expect(pauseMenuOpen(world) && state.paused, "Start on the pad opens the pause menu");
    driver.tapPad(GamepadButton.DPadDown);
    driver.step();
    const bombs = state.bombs;
    const moved = focusedPauseAction(world) === SwarmPauseAction.Settings;
    driver.tapPad(GamepadButton.South);
    driver.step(SETTLE_FRAMES);
    expect(moved && settingsMenuOpen(world) && state.bombs === bombs && simulationSnapshot(world, driver) === frozen,
        "the d-pad moves the pause menu focus and South opens SETTINGS without dropping a bomb");
    driver.tap(Key.Escape);
    driver.step(MENU_SWAP_FRAMES);
    driver.tapPad(GamepadButton.Start);
    driver.step();
    expect(!pauseMenuOpen(world) && !settingsMenuOpen(world) && !state.paused, "Start on the pad resumes from the pause menu it came back to");
}

function checkRestartFromPause(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const state = driver.state;
    state.score = SCORE_BEFORE_RESTART;
    openPauseMenu(driver);
    const chosen = choosePauseAction(world, driver, SwarmPauseAction.Restart);
    driver.step(RESTART_FRAMES);
    expect(chosen && state.phase === SwarmPhase.Playing && state.score === 0 && state.wave === config.waves.firstWave && !state.paused && !pauseMenuOpen(world) && driver.enemyCount() === 0,
        `RESTART RUN starts a fresh run (${state.phase}, score ${state.score}, wave ${state.wave}, ${driver.enemyCount()} enemies)`);
}

function sameChoices(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

function checkRerollAndSkip(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string, audio: SwarmHostCommandLog): void {
    const state = driver.state, augments = config.augments;
    expect(state.rerolls === augments.rerollsPerRun, `a run starts with ${augments.rerollsPerRun} reroll (${state.rerolls})`);
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    const offeredBefore = audio.playsOf("augmentOffered.wav").length, rerollsBefore = audio.playsOf("reroll.wav").length, skipsBefore = audio.playsOf("skip.wav").length;
    offerAugments(world, state);
    driver.step();
    expect(audio.playsOf("augmentOffered.wav").length === offeredBefore + ONE_PLAY, "an augment offer plays its cue once");
    const offered = [...state.augmentChoices];
    expect(screenText().includes(`reroll (${state.rerolls} left)`) && screenText().includes(`skip for +${augments.skipBombs} bomb`),
        "the augment banner shows the reroll with the rerolls left and the skip");
    driver.tap(Key.R);
    driver.step();
    const rerolled = [...state.augmentChoices];
    expect(state.phase === SwarmPhase.Choosing && rerolled.length === offered.length && new Set(rerolled).size === rerolled.length
        && rerolled.every(index => !offered.includes(index)) && state.rerolls === augments.rerollsPerRun - ONE_REROLL,
        `R rerolls to new distinct augments and spends the reroll (${offered.join(",")} -> ${rerolled.join(",")}, ${state.rerolls} left)`);
    expect(rerolled.every(index => screenText().includes(augments.list[index].name)) && screenText().includes(NO_REROLLS_TEXT),
        "the banner lists the rerolled augments and says no rerolls are left");
    driver.tap(Key.R);
    driver.step();
    expect(sameChoices(state.augmentChoices, rerolled) && state.rerolls === NO_REROLLS, "R with no rerolls left changes nothing");
    expect(audio.playsOf("reroll.wav").length === rerollsBefore + ONE_PLAY && audio.playsOf("augmentOffered.wav").length === offeredBefore + ONE_PLAY,
        "the reroll plays its cue once, and no second offer cue, and R with none left plays nothing");
    const cap = teamLoadoutOf(world).maxBombs, owned = augmentsOwned(state.augmentPicks);
    state.bombs = cap;
    driver.tap(Key.X);
    driver.step();
    expect(state.phase === SwarmPhase.Playing && state.bombs === cap + augments.skipBombs && augmentsOwned(state.augmentPicks) === owned,
        `X skips the pick for +${augments.skipBombs} bomb, past the cap of ${cap} (${state.bombs} bombs)`);
    expect(audio.playsOf("skip.wav").length === skipsBefore + ONE_PLAY && audio.playsOf("augmentPicked.wav").length === NO_PLAYS, "the skip plays its cue, not the pick cue");
    state.rerolls = ONE_REROLL;
    offerAugments(world, state);
    driver.step();
    const beforeKey = [...state.augmentChoices];
    driver.tap(Key.Num4);
    driver.step();
    const afterKey = [...state.augmentChoices];
    driver.tapPad(GamepadButton.RightBumper);
    driver.step();
    expect(!sameChoices(beforeKey, afterKey) && state.phase === SwarmPhase.Playing && state.bombs === cap + augments.skipBombs + augments.skipBombs,
        "4 rerolls and the pad's right bumper skips");
    offerAugments(world, state);
    driver.step();
    driver.tap(Key.Num1);
    driver.step();
    expect(state.phase === SwarmPhase.Playing && audio.playsOf("augmentPicked.wav").length === ONE_PLAY, "picking an augment plays the pick cue");
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function productOfStartingAugments(config: SwarmConfig, model: ShipModel, multiplier: (augment: AugmentConfig) => number): number {
    let product = UNSCALED;
    for (const starting of model.startingAugments) {
        const augment = config.augments.list.find(candidate => candidate.name === starting.augment);
        if (augment !== undefined) product *= multiplier(augment) ** starting.picks;
    }
    return product;
}

function sumOfStartingAugments(config: SwarmConfig, model: ShipModel, added: (augment: AugmentConfig) => number): number {
    let sum = 0;
    for (const starting of model.startingAugments) {
        const augment = config.augments.list.find(candidate => candidate.name === starting.augment);
        if (augment !== undefined) sum += added(augment) * starting.picks;
    }
    return sum;
}

function checkShipLoadout(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, model: number, screenText: () => string): void {
    const state = driver.state, shipModel = config.shipModels[model], loadout = loadoutSnapshot(shipLoadoutOf(world, model));
    const fireRate = config.weapon.fireRateShotsPerSecond * shipModel.fireRateMultiplier * productOfStartingAugments(config, shipModel, augment => augment.fireRateMultiplier);
    const moveSpeed = config.ship.speedUnitsPerSecond * shipModel.moveSpeedMultiplier * productOfStartingAugments(config, shipModel, augment => augment.moveSpeedMultiplier);
    const bombRadius = config.bomb.radiusUnits * shipModel.bombRadiusMultiplier * productOfStartingAugments(config, shipModel, augment => augment.bombRadiusMultiplier);
    const bulletsPerShot = config.weapon.bulletsPerShot + sumOfStartingAugments(config, shipModel, augment => augment.bulletsPerShotAdded);
    const lives = config.ship.startLives + shipModel.maxLivesAdded;
    expect(driver.ship().model === model && state.lives === lives && closeTo(loadout.fireRateShotsPerSecond, fireRate) && closeTo(loadout.moveSpeedUnitsPerSecond, moveSpeed)
        && closeTo(loadout.bombRadiusUnits, bombRadius) && loadout.bulletsPerShot === bulletsPerShot && shipSpriteImage(world) === shipModel.sprite,
        `the ${shipModel.name} starts with ${state.lives} lives, fire rate ${loadout.fireRateShotsPerSecond.toFixed(MS_DECIMALS)}/s, ${loadout.bulletsPerShot} bullet(s) per shot, `
        + `speed ${loadout.moveSpeedUnitsPerSecond.toFixed(MS_DECIMALS)}, bomb radius ${loadout.bombRadiusUnits.toFixed(MS_DECIMALS)} and its own sprite`);
    const startX = driver.ship().xUnits;
    driver.hold([Key.D]);
    driver.step(STICK_MEASURED_FRAMES);
    driver.hold(NO_KEYS);
    driver.step();
    const travel = driver.ship().xUnits - startX;
    driver.hold([Key.Right]);
    driver.step();
    driver.hold(NO_KEYS);
    const bullets = driver.bulletHeadings().length;
    state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
    const shockwave = shockwaveFor(config.bomb.shockwaves, loadout.bombRadiusUnits);
    expect(closeTo(travel, moveSpeed * STICK_MEASURED_FRAMES * FRAME_MS / MS_PER_SECOND) && bullets === bulletsPerShot && driver.animationsOf(shockwave.prefab).length === ONE_SHOCKWAVE,
        `the ${shipModel.name} moves ${travel.toFixed(MS_DECIMALS)} units in ${STICK_MEASURED_FRAMES} frames, fires ${bullets} bullet(s) and bombs with the ${shockwave.radiusUnits}-unit shockwave`);
    const tags = shipModel.startingAugments.map(starting => config.augments.list.find(augment => augment.name === starting.augment)?.tag ?? starting.augment);
    expect(tags.every(tag => screenText().includes(`${tag} x`)), `the HUD lists the ${shipModel.name}'s starting augments (${tags.join(", ") || "none"})`);
}

async function checkShipLoadouts(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): Promise<void> {
    const options = world.resources.get(SwarmRunOptions);
    for (let model = 0; model < config.shipModels.length; model++) {
        for (let press = 0; press < config.shipModels.length && options.ship !== model; press++) {
            driver.tap(Key.D);
            driver.step();
        }
        await startRunFromTitle(driver);
        checkShipLoadout(world, driver, config, model, screenText);
        expect(await quitToTitle(world, driver), `QUIT TO TITLE leaves the ${config.shipModels[model].name} run for the title screen`);
    }
}

async function checkHard(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): Promise<void> {
    const state = driver.state, options = world.resources.get(SwarmRunOptions), waves = config.waves, hard = config.difficulties[HARD_DIFFICULTY];
    const spawner = world.resources.get(PrefabSpawner);
    const jitter = waves.enemySpeedJitterFraction;
    waves.enemySpeedJitterFraction = NO_OFFSET;
    for (let press = 0; press < DIFFICULTY_COUNT && options.difficulty !== HARD_DIFFICULTY; press++) {
        driver.tap(Key.S);
        driver.step();
    }
    await startRunFromTitle(driver);
    expect(state.difficulty === HARD_DIFFICULTY && state.bombs === config.bomb.startBombs + hard.startBombsAdded && (screenText().split(LINE_BREAK).find(line => line.includes(HUD_STATUS_MARK))?.includes(hard.name) ?? false),
        `${hard.name} starts with ${state.bombs} bomb(s) and shows on the HUD status line`);
    state.lives = SAFE_LIVES;
    state.combo = NO_COMBO;
    const swarmerPoints = spawner.templateOf(enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX)).rootComponentDefaults(Enemy)?.points ?? NO_HIT_POINTS;
    const gain = killSwarmerBesideShip(world, driver, config, driver.shipPosition().x + BEHAVIOUR_OFFSET_UNITS);
    expect(gain === Math.round(swarmerPoints * hard.scoreMultiplier), `a ${swarmerPoints}-point kill scores ${gain} on ${hard.name} (x${hard.scoreMultiplier})`);
    driver.runUntil(() => state.waveEnemyTarget > 0 && driver.enemyCount() >= MIN_PAUSE_ENEMIES, () => driver.hold(NO_KEYS));
    const normalCount = waveCurveValueAt(waves.enemyCount, rampStepsAt(waves, state.wave));
    const speedCurve = waveCurveValueAt(waves.enemySpeedMultiplier, rampStepsAt(waves, state.wave));
    const kinds = waves.enemies.map(kind => kind.prefab === undefined ? undefined : spawner.templateOf(kind.prefab).rootComponentDefaults(Enemy)).filter(kind => kind !== undefined);
    let scaled = 0, unmatched = 0;
    const enemies = new EntityQuery(world, [Enemy]);
    enemies.stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
        const kind = kinds.find(candidate => enemy.hitPoints === scaledHitPoints(candidate.hitPoints, hard.enemyHitPointsMultiplier)
            && closeTo(enemy.speedUnitsPerSecond, candidate.speedUnitsPerSecond * speedCurve * hard.enemySpeedMultiplier));
        if (kind === undefined) unmatched++;
        else if (enemy.hitPoints > kind.hitPoints) scaled++;
    });
    enemies.dispose();
    const countScale = world.resources.get(SwarmArena).enemyCountScale;
    const normalTarget = scaledEnemyCount(normalCount, countScale), hardTarget = scaledEnemyCount(normalCount * hard.enemyCountMultiplier, countScale);
    expect(state.waveEnemyTarget === hardTarget && hardTarget > normalTarget,
        `wave ${state.wave} on ${hard.name} sends ${state.waveEnemyTarget} enemies instead of ${normalTarget} (x${countScale.toFixed(UNIT_DECIMALS)} for the arena)`);
    expect(unmatched === 0 && scaled > 0, `every ${hard.name} enemy has x${hard.enemyHitPointsMultiplier} hit points and x${hard.enemySpeedMultiplier} speed (${scaled} tougher, ${unmatched} off)`);
    const bosses = config.bosses, stats = bosses.hiveQueen.stats;
    destroyEnemies(world, INCLUDING_BOSSES);
    state.wave = bosses.everyWaves;
    state.intermissionRemainingMs = FRAME_MS;
    const queen = awaitBossWave(world, driver, bosses.everyWaves, ONE_BOSS)[0];
    const hitPoints = scaledHitPoints(bossHitPointsAt(stats, FIRST_CYCLE), hard.bossHitPointsMultiplier);
    expect(queen !== undefined && queen.enemy.hitPoints === hitPoints && hitPoints > stats.hitPoints,
        `the ${stats.name} has ${queen?.enemy.hitPoints} hit points on ${hard.name} (${stats.hitPoints} on normal)`);
    waves.enemySpeedJitterFraction = jitter;
}

async function runPauseAndRunOptions(): Promise<void> {
    log("--- Swarm pause menu and run options");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    unlockEverySwarmOption(world);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        hostCommands.drain();
    });
    const config = world.resources.get(SwarmConfig);
    const screenText = () => screen.text();
    driver.step(SETTLE_FRAMES);
    checkTitleSelection(world, driver, config, screenText);
    const navigations = hostCommands.playsOf("uiNavigate.wav").length, confirmsBeforeStart = hostCommands.playsOf("uiConfirm.wav").length;
    expect(navigations > NO_PLAYS, `changing the ship or difficulty on the title plays the navigate cue (${navigations})`);
    await startRunFromTitle(driver);
    expect(hostCommands.playsOf("uiConfirm.wav").length === confirmsBeforeStart + ONE_PLAY, "starting a run plays the confirm cue once");
    const confirmsBeforePause = hostCommands.playsOf("uiConfirm.wav").length;
    const frozen = checkPauseFreezes(world, driver, platform, screenText);
    expect(hostCommands.playsOf("uiConfirm.wav").length === confirmsBeforePause + ONE_PLAY, "opening the pause menu plays the confirm cue");
    checkSettingsFromPause(world, driver, frozen);
    checkResume(world, driver);
    checkPadPause(world, driver);
    checkRestartFromPause(world, driver, config);
    checkRerollAndSkip(world, driver, config, screenText, hostCommands);
    expect(await quitToTitle(world, driver) && driver.enemyCount() === 0 && !driver.state.paused && platform.quitCount === 0 && screenText().includes(fullLogoRow(config.hud.logo, FIRST_LOGO_ROW)),
        "QUIT TO TITLE clears the field and returns to the title screen without quitting");
    await checkShipLoadouts(world, driver, config, screenText);
    await checkHard(world, driver, config, screenText);
    openPauseMenu(driver);
    choosePauseAction(world, driver, SwarmPauseAction.QuitGame);
    driver.step();
    expect(platform.quitCount === 1, "QUIT GAME in the pause menu quits");
}

async function runOnCells(): Promise<void> {
    log("--- Swarm on cells");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    const presenter = new AnsiCellPresenter(terminal);
    await startCellsDemo(world, presenter, SWARM_PROJECT);
    const audio = new SwarmHostCommandLog();
    audio.install(world);
    const afterStep = () => {
        screen.write(terminal.text());
        terminal.clear();
        audio.drain();
    };
    const driver = new SwarmDriver(world, afterStep);
    const state = driver.state;
    const config = world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives, startBombs = config.bomb.startBombs, bombRadiusUnits = config.bomb.radiusUnits;

    driver.step(SETTLE_FRAMES);
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Title, "the game opens on the title screen");
    expect(screen.text().includes("press ENTER to start"), "the title screen is drawn as HUD text");
    const titleMusic = audio.playsOf("musicTitle.wav");
    expect(audio.playCount() === ONE_PLAY && titleMusic.length === ONE_PLAY && titleMusic[0].loop, `the title screen plays only the looping title music (${audio.playCount()} plays)`);

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Playing, `Enter starts a game (${state.phase})`);
    expect(state.score === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        `a new game starts at score 0, wave 1, ${startLives} lives, ${startBombs} bombs`);
    expect(screen.text().includes(`SCORE 0   WAVE 1   LIVES ${startLives}   BOMBS ${startBombs}`), "the HUD shows score, wave, lives and bombs");
    const musicPlays = audio.playsOf("musicGameplay.wav");
    expect(musicPlays.length === ONE_PLAY && musicPlays[0].loop, `a game starts the gameplay music once, looping (${musicPlays.length} plays)`);
    driver.step();
    expect(screen.text().includes("W A V E   1"), "the wave banner shows before the first wave");
    driver.tap(Key.Tab);
    driver.step(SETTLE_FRAMES);
    expect(!screen.text().includes("SCORE 0") && !screen.text().includes("W A V E   1"), "Tab hides the HUD");
    driver.tap(Key.Tab);
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes("SCORE 0") && screen.text().includes("W A V E   1"), "Tab shows the HUD again");

    const hit = driver.runUntil(() => state.lives < startLives, () => driver.hold(NO_KEYS));
    expect(hit && state.lives === startLives - 1, `enemy contact costs one life (${state.lives} left)`);
    expect(driver.ship().invulnerableRemainingMs > 0, "losing a life makes the ship invulnerable");
    expect(driver.animationsOf(config.effects.shipHit).length > 0, "losing a life plays the ship hit animation");
    let overlapsWhileInvulnerable = 0;
    driver.runUntil(() => driver.ship().invulnerableRemainingMs <= FRAME_MS, () => driver.ramNearest(), () => {
        if (driver.enemiesTouchingShip() > 0) overlapsWhileInvulnerable++;
    });
    driver.hold(NO_KEYS);
    expect(overlapsWhileInvulnerable > 0, `the invulnerable ship rammed enemies (${overlapsWhileInvulnerable} frames touching)`);
    expect(state.lives === startLives - 1, `invulnerability prevented further hits (${state.lives} lives)`);

    state.lives = SAFE_LIVES;
    const killsBeforeFiring = state.kills, scoreBeforeFiring = state.score;
    let bulletsSeen = 0;
    const killed = driver.runUntil(() => state.kills > killsBeforeFiring, () => driver.aimAtNearest(), () => {
        bulletsSeen = Math.max(bulletsSeen, driver.bulletCount());
    });
    expect(bulletsSeen > 0, `holding an arrow fires bullets (up to ${bulletsSeen} in flight)`);
    expect(killed && state.score > scoreBeforeFiring, `firing kills enemies and the score rises (${state.kills} kills, score ${state.score})`);
    expect(audio.playsOf("shoot.wav").length > NO_PLAYS, `firing plays the shoot sound (${audio.playsOf("shoot.wav").length} plays)`);
    expect(audio.playsOf("hit.wav").length > NO_PLAYS, `hits play the hit sound (${audio.playsOf("hit.wav").length} plays)`);
    expect(audio.playsOf("waveStart.wav").length === FIRST_WAVE_START_PLAYS, `wave 1 played its start sound once (${audio.playsOf("waveStart.wav").length})`);

    const cleared = driver.runUntil(() => state.wave === SECOND_WAVE, () => driver.aimAtNearest());
    driver.hold(NO_KEYS);
    expect(cleared && driver.enemyCount() === 0, `clearing wave 1 advances to wave ${state.wave}`);
    expect(state.phase === SwarmPhase.Choosing, `clearing wave 1 offers the first augment pick (${state.phase})`);
    driver.tap(Key.X);
    driver.step();
    expect(screen.text().includes(`W A V E   ${SECOND_WAVE}`), "the wave banner announces the next wave");

    const gathered = driver.runUntil(() => driver.enemiesWithin(bombRadiusUnits) >= MIN_BOMB_TARGETS, () => driver.hold(NO_KEYS));
    const bombsBefore = state.bombs, killsBefore = state.kills, near = driver.enemiesWithin(bombRadiusUnits);
    const hitPlaysBeforeBomb = audio.playsOf("hit.wav").length;
    driver.tap(Key.Space);
    driver.step();
    const hitPlaysInBombFrame = audio.playsOf("hit.wav").length - hitPlaysBeforeBomb;
    expect(audio.playsOf("bomb.wav").length === ONE_PLAY && hitPlaysInBombFrame <= MAX_HIT_SOUNDS_PER_FRAME,
        `the bomb plays its sound once and no hit per kill (${hitPlaysInBombFrame} hit plays for ${state.kills - killsBefore} kills)`);
    expect(audio.playsOf("waveStart.wav").length === SECOND_WAVE_START_PLAYS, `wave 2 played its start sound once (${audio.playsOf("waveStart.wav").length} in all)`);
    expect(audio.mostPlaysInOneFrameOf("hit.wav") <= MAX_HIT_SOUNDS_PER_FRAME,
        `at most ${MAX_HIT_SOUNDS_PER_FRAME} hit sound plays per frame (${audio.mostPlaysInOneFrameOf("hit.wav")})`);
    expect(gathered, `enemies gathered within the bomb radius (${near})`);
    expect(state.bombs === bombsBefore - 1, `the bomb used a charge (${bombsBefore} -> ${state.bombs})`);
    expect(driver.enemiesWithin(bombRadiusUnits) === 0 && state.kills >= killsBefore + near,
        `the bomb cleared every enemy within its radius (${state.kills - killsBefore} killed)`);
    expect(driver.shockwaveCount() === ONE_SHOCKWAVE, `the bomb spawned one shockwave (${driver.shockwaveCount()})`);
    const baseShockwave = shockwaveFor(config.bomb.shockwaves, bombRadiusUnits);
    expect(driver.animationsOf(baseShockwave.prefab).length === ONE_SHOCKWAVE, `the bomb plays the ${baseShockwave.radiusUnits}-unit shockwave for its ${bombRadiusUnits}-unit radius`);
    const animationsFinished = driver.runUntil(() => driver.animationCount() === 0, () => driver.hold(NO_KEYS));
    expect(animationsFinished, "effect animations remove themselves after their last frame");

    checkHeartbeat(driver, config, audio);
    state.lives = LAST_LIFE;
    const over = driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    driver.step();
    expect(over && state.lives === 0, "losing the last life ends the game");
    const heartbeats = audio.playsOf("heartbeat.wav");
    expect(heartbeats.length > ONE_PLAY && heartbeats.every(beat => audio.isStopped(beat.voice)), `game over stops the heartbeat (${heartbeats.length} heartbeats, all stopped)`);
    const highScoreChimes = audio.playsOf("newHighScore.wav").length;
    driver.step(Math.ceil(config.audioCues.newHighScoreDelayMs / FRAME_MS) + EXTRA_FRAME);
    expect(highScoreChimes === NO_PLAYS && audio.playsOf("newHighScore.wav").length === ONE_PLAY,
        `a new high score chimes once, ${config.audioCues.newHighScoreDelayMs} ms after the game over sting (${highScoreChimes} -> ${audio.playsOf("newHighScore.wav").length})`);
    expect(driver.shipOpacity() === HIDDEN_OPACITY && driver.sparkCount() > 0, "the ship is hidden and bursts into sparks in its place");
    expect(screen.text().includes("GAME OVER") && screen.text().includes("press R to restart"), "the game over screen is drawn as HUD text");
    expect(audio.playsOf("gameOver.wav").length === ONE_PLAY, `game over plays its sound once (${audio.playsOf("gameOver.wav").length})`);

    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing, `R restarts (${state.phase})`);
    expect(state.score === 0 && state.kills === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        "the restarted game has fresh state");
    expect(driver.enemyCount() === 0 && driver.bulletCount() === 0 && driver.sparkCount() === 0 && driver.shockwaveCount() === 0 && driver.swarmEffectCount() === 0,
        "restarting cleared every enemy, bullet, spark, shockwave and effect");
    const musicAfterRestart = audio.playsOf("musicGameplay.wav");
    expect(musicAfterRestart.length === ONE_PLAY && !audio.isStopped(musicAfterRestart[0].voice), "a quick restart fades the still-fading gameplay music back in instead of restarting it");
    const loaded = audio.loadedFiles();
    expect(!loaded.includes(UNMATCHED_CLIP) && CORE_SOUND_FILES.every(file => loaded.includes(file)),
        `every LOAD_CLIP carries the bytes of a swarm sound file, and each file was loaded (${loaded.join(", ")})`);

    checkAugments(world, driver, config, () => screen.text());
    checkWeaponAugments(world, driver, config, () => screen.text());
    checkEnemyBehaviours(world, driver, config, audio);
    checkGameFeel(world, driver, config, () => screen.text());
    checkGameOverSummary(world, driver, config, () => screen.text());
    checkBosses(world, driver, config, audio, () => screen.text());
    sampleBossWave(world, driver, config, afterStep);
    prepareSwarmWithoutBosses(world, driver, config);
    const perfWaveEnemies = waveCurveValueAt(config.waves.enemyCount, rampStepsAt(config.waves, SWARM_PERF_WAVE));
    expect(perfWaveEnemies >= PERF_MIN_WAVE_ENEMIES, `wave ${SWARM_PERF_WAVE} sends ${perfWaveEnemies} enemies`);
    state.wave = SWARM_PERF_WAVE;
    state.lives = SAFE_LIVES;
    driver.runUntil(() => state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * PERF_SPAWNED_FRACTION_BEFORE_MEASURING,
        () => driver.hold([Key.Right, Key.Up]));
    const swarmStepTimesMs = stepTimesMs(world, afterStep);
    const alive = driver.enemyCount();
    const medianMs = median(swarmStepTimesMs);
    log(`wave ${state.wave}: ${alive} enemies alive, ${world.enabledEntityCount} entities; ${describeStepTimes(swarmStepTimesMs, WAVE_10_STEP_BUDGET_MS)}`);
    expect(state.wave === SWARM_PERF_WAVE && alive >= PERF_MIN_ENEMIES_ALIVE, `wave ${SWARM_PERF_WAVE} fields thousands of enemies (${alive} alive)`);
    expect(medianMs < WAVE_10_STEP_BUDGET_MS, `a wave ${SWARM_PERF_WAVE} step stays under ${WAVE_10_STEP_BUDGET_MS} ms (median ${medianMs.toFixed(MS_DECIMALS)} ms)`);
    expect(screen.text().includes(`WAVE ${SWARM_PERF_WAVE}`) && screen.text().includes("FPS"), "the HUD shows the wave and FPS during the swarm");

    driver.hold(NO_KEYS);
    driver.tap(Key.Escape);
    driver.step();
    expect(platform.quitCount === 0 && pauseMenuOpen(world) && state.paused, "Esc during play opens the pause menu instead of quitting");
    driver.tap(Key.C, CTRL);
    driver.step();
    expect(platform.quitCount === 1, "Ctrl+C quits from the pause menu");
    expect(audio.gamepadCommandCount() === NO_GAMEPAD_COMMANDS,
        `the keyboard-only run, which lost lives and dropped a bomb, records no gamepad command (${describeCommands(audio.gamepadCommandsSince(NO_GAMEPAD_COMMANDS))})`);
    expect(gamepadChannelWarnings.length === 0, `the keyboard-only run logs no gamepad host command warning (${gamepadChannelWarnings.length})`);
    expect(audio.playsOf("unlock.wav").length >= ONE_PLAY, `reaching wave 5 from wave 1 plays the unlock fanfare (${audio.playsOf("unlock.wav").length})`);
    expect(audio.mostPlaysInOneFrameOf("uiConfirm.wav") <= ONE_PLAY && audio.mostPlaysInOneFrameOf("uiNavigate.wav") <= ONE_PLAY && audio.mostPlaysInOneFrameOf("augmentOffered.wav") <= ONE_PLAY,
        "each cue sound plays at most once per frame");
}

async function runWithPad(): Promise<void> {
    log("--- Swarm with a gamepad");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        terminal.clear();
        hostCommands.drain();
    });
    const state = driver.state;
    const config = world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives, startBombs = config.bomb.startBombs;
    const bombRumble = rumbleOf(config.bombRumble), shipHitRumble = rumbleOf(config.shipHitRumble);

    driver.step(SETTLE_FRAMES);
    driver.connectPad();
    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Playing, `Start on the title screen starts a game (${state.phase})`);
    state.lives = SAFE_LIVES;

    const halfTravel = driver.stickTravelX(HALF_DEFLECTED_STICK, STICK_MEASURED_FRAMES);
    const fullTravel = driver.stickTravelX(-FULL_STICK, STICK_MEASURED_FRAMES);
    expect(fullTravel > 0 && Math.abs(halfTravel / fullTravel - HALF) < HALF_SPEED_TOLERANCE,
        `a half-deflected left stick moves the ship half as far as a full one (${halfTravel.toFixed(UNIT_DECIMALS)} vs ${fullTravel.toFixed(UNIT_DECIMALS)} units)`);

    driver.tiltStick(GamepadAxis.RightX, STICK_BELOW_FIRE_THRESHOLD);
    driver.step(STICK_FIRE_FRAMES);
    expect(driver.bulletCount() === 0, `the right stick below its threshold fires nothing (${driver.bulletCount()} bullets)`);

    driver.tiltStick(GamepadAxis.RightX, Math.cos(STICK_AIM_RAD));
    driver.tiltStick(GamepadAxis.RightY, Math.sin(STICK_AIM_RAD));
    driver.step(STICK_FIRE_FRAMES);
    const headings = driver.bulletHeadings();
    expect(headings.length > 0 && headings.every(heading => Math.abs(heading - STICK_AIM_RAD) < AIM_TOLERANCE_RAD),
        `the right stick past its threshold fires bullets along the stick (${headings.length} bullets)`);
    driver.tiltStick(GamepadAxis.RightX, STICK_AT_REST);
    driver.tiltStick(GamepadAxis.RightY, STICK_AT_REST);

    const bombsBefore = state.bombs;
    const commandsBeforeBomb = hostCommands.gamepadCommandCount();
    driver.tapPad(GamepadButton.South);
    driver.step();
    expect(state.bombs === bombsBefore - 1, `South drops a bomb (${bombsBefore} -> ${state.bombs})`);
    const bombCommands = hostCommands.gamepadCommandsSince(commandsBeforeBomb);
    expect(areOnly(bombCommands, bombRumble), `the bomb records one rumble with the bomb values (${describeCommands(bombCommands)})`);

    state.lives = SECOND_TO_LAST_LIFE;
    const commandsBeforeHit = hostCommands.gamepadCommandCount();
    const hit = driver.runUntil(() => state.lives === LAST_LIFE, () => driver.hold(NO_KEYS));
    const hitCommands = hostCommands.gamepadCommandsSince(commandsBeforeHit);
    expect(hit && areOnly(hitCommands, shipHitRumble), `losing a life records one rumble with the hit values (${describeCommands(hitCommands)})`);

    const commandsBeforeLastHit = hostCommands.gamepadCommandCount();
    const over = driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    expect(over, "losing the last life ends the padded game");
    const lastHitCommands = hostCommands.gamepadCommandsSince(commandsBeforeLastHit);
    expect(areOnly(lastHitCommands, shipHitRumble), `losing the last life records one rumble with the hit values (${describeCommands(lastHitCommands)})`);
    driver.tapPad(GamepadButton.Start);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing, `Start after game over restarts (${state.phase})`);
    expect(state.score === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        "the pad-restarted game has fresh state");

    const offeredAugment = config.augments.list.length - 1;
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [offeredAugment];
    driver.tapPad(GamepadButton.West);
    driver.step();
    expect(phaseOf(state) === SwarmPhase.Playing && picksOf(state.augmentPicks, offeredAugment) === ONE_PICK,
        `West on the pad picks the first offered augment (${config.augments.list[offeredAugment].name})`);
}

function rgbAt(frame: PixelFrame, index: number): number {
    const i = index * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function pixelsMatching(frame: PixelFrame, firstRow: number, lastRow: number, matches: (rgb: number) => boolean): number {
    let count = 0;
    for (let index = firstRow * frame.widthPx; index < lastRow * frame.widthPx; index++) if (matches(rgbAt(frame, index))) count++;
    return count;
}

async function runOnPixels(): Promise<void> {
    log("--- Swarm on pixels");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const audio = new SwarmHostCommandLog();
    audio.install(world);
    const driver = new SwarmDriver(world, () => {
        presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
        audio.drain();
    });
    const isPainted = (rgb: number) => rgb !== BACKGROUND_RGB;
    const swarmerRgb = swarmerColorOf(world);
    const isSwarmer = (rgb: number) => rgb === swarmerRgb;

    driver.step(SETTLE_FRAMES);
    const title = presenter.lastFrame!;
    expect(title.widthPx === PIXEL_SIZE.widthPx && title.heightPx === PIXEL_SIZE.heightPx, "the pixel frame has the presenter's size");
    expect(pixelsMatching(title, 0, title.heightPx, isPainted) > 0, "the title screen paints pixels");

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    const swarmersVisible = driver.runUntil(() => pixelsMatching(presenter.lastFrame!, 0, PIXEL_SIZE.heightPx, isSwarmer) > 0, () => driver.hold(NO_KEYS));
    const playing = presenter.lastFrame!;
    expect(swarmersVisible, `swarmers are drawn in their colour (${pixelsMatching(playing, 0, playing.heightPx, isSwarmer)} px)`);
    expect(pixelsMatching(playing, 0, HUD_BAND_PX, isPainted) > 0, "the HUD text paints the top band");
    expect(pixelsMatching(playing, HUD_BAND_PX, playing.heightPx, isPainted) > 0, "the playfield paints non-background pixels");
    const musicPlays = audio.playsOf("musicGameplay.wav");
    expect(musicPlays.length === ONE_PLAY && musicPlays[0].loop, "the gameplay music plays, looping, on pixels too");

    openPauseMenu(driver);
    expect(platform.quitCount === 0 && pauseMenuOpen(world), "Esc opens the pause menu on pixels too");
    choosePauseAction(world, driver, SwarmPauseAction.QuitGame);
    driver.step();
    expect(platform.quitCount === 1, "QUIT GAME in the pause menu quits on pixels");
}

interface ArenaSample {
    readonly label: string;
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly fullWidthUnits: number;
    readonly fullHeightUnits: number;
    readonly unscaledEnemyCount: number;
    readonly enemyCountScale: number;
    readonly waveEnemyTarget: number;
    readonly firstSpawns: string;
    readonly leftMaskUnits: number;
    readonly topMaskUnits: number;
    readonly pixelsPerScreenUnit: number | undefined;
}

function describeArena(sample: ArenaSample): string {
    return `${sample.label}: arena ${sample.widthUnits}x${sample.heightUnits}, wave ${ARENA_SAMPLE_WAVE} sends ${sample.waveEnemyTarget}`;
}

async function sampleArenaWave(label: string, world: DebugWorld, afterStep: () => void): Promise<ArenaSample> {
    const driver = new SwarmDriver(world, afterStep);
    const state = driver.state, config = world.resources.get(SwarmConfig), waves = config.waves;
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.wave = ARENA_SAMPLE_WAVE;
    state.lives = SAFE_LIVES;
    state.intermissionRemainingMs = waves.intermissionMs;
    driver.runUntil(() => driver.enemyCount() >= ARENA_SAMPLE_SPAWNS, () => driver.hold(NO_KEYS));
    const arena = world.resources.get(SwarmArena), entities = world.entityManager;
    const frames = new EntityQuery(world, [SwarmArenaFrame]);
    const frame = frames.tryGetSingleton({frame: SwarmArenaFrame})?.frame;
    frames.dispose();
    const maskSize = (entity: Entity | undefined) => entity === undefined ? undefined : entities.getComponent<UiSize>(entity, UiSize);
    const sample: ArenaSample = {
        label, widthUnits: arena.halfWidthUnits / HALF, heightUnits: arena.halfHeightUnits / HALF, fullWidthUnits: config.arena.widthUnits, fullHeightUnits: config.arena.heightUnits,
        unscaledEnemyCount: waveCurveValueAt(waves.enemyCount, rampStepsAt(waves, ARENA_SAMPLE_WAVE)) * difficultyAt(config, world.resources.get(SwarmRunOptions).difficulty).enemyCountMultiplier,
        enemyCountScale: arena.enemyCountScale, waveEnemyTarget: state.waveEnemyTarget, firstSpawns: positionsOf(world, Enemy).join(" "),
        leftMaskUnits: maskSize(frame?.left)?.width ?? NO_MASK_UNITS, topMaskUnits: maskSize(frame?.top)?.height ?? NO_MASK_UNITS,
        pixelsPerScreenUnit: world.resources.tryGet(PixelRenderSettings)?.pixelsPerScreenUnitX,
    };
    world.stop();
    return sample;
}

async function pixelArenaSample(size: PixelPresenterSize): Promise<ArenaSample> {
    const presenter = new MemoryPixelPresenter(size);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    return sampleArenaWave(`${size.widthPx}x${size.heightPx} px`, world, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
}

async function cellArenaSample(size: {columns: number, rows: number}): Promise<ArenaSample> {
    const terminal = new MemoryTerminal(size);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    return sampleArenaWave(`${size.columns}x${size.rows} cells`, world, () => terminal.clear());
}

async function runArenaSizes(): Promise<void> {
    log("--- Swarm arena sizes");
    const reference = await pixelArenaSample(REFERENCE_PIXEL_SIZE);
    const fullHd = await pixelArenaSample(FULL_HD_PIXEL_SIZE);
    const laptop = await pixelArenaSample(LAPTOP_PIXEL_SIZE);
    const largeTerminal = await cellArenaSample(LARGE_TERMINAL_SIZE);
    const smallTerminal = await cellArenaSample(SMALL_TERMINAL_SIZE);
    expect(reference.widthUnits === reference.fullWidthUnits && reference.heightUnits === reference.fullHeightUnits && reference.enemyCountScale === FULL_ARENA_SCALE
        && reference.waveEnemyTarget === Math.round(reference.unscaledEnemyCount) && reference.pixelsPerScreenUnit === REFERENCE_PIXELS_PER_SCREEN_UNIT,
        `a 1280x720 page plays the full ${reference.fullWidthUnits}x${reference.fullHeightUnits} arena unscaled at ${reference.pixelsPerScreenUnit} px per unit (${describeArena(reference)})`);
    for (const sample of [fullHd, laptop, largeTerminal]) {
        expect(sample.widthUnits === reference.widthUnits && sample.heightUnits === reference.heightUnits && sample.waveEnemyTarget === reference.waveEnemyTarget
            && sample.firstSpawns === reference.firstSpawns,
            `the same seed plays the same wave ${ARENA_SAMPLE_WAVE} on a larger screen (${describeArena(sample)}; ${describeArena(reference)})`);
    }
    expect(fullHd.pixelsPerScreenUnit === FULL_HD_PIXELS_PER_SCREEN_UNIT && fullHd.leftMaskUnits === NO_MASK_UNITS && fullHd.topMaskUnits === NO_MASK_UNITS,
        `full HD zooms to ${fullHd.pixelsPerScreenUnit} px per unit and fills the screen with the arena (${fullHd.leftMaskUnits} and ${fullHd.topMaskUnits} units of mask)`);
    expect(laptop.pixelsPerScreenUnit === REFERENCE_PIXELS_PER_SCREEN_UNIT && laptop.leftMaskUnits > NO_MASK_UNITS && laptop.topMaskUnits > NO_MASK_UNITS,
        `1366x768 keeps whole pixels and masks the space around the arena (${laptop.leftMaskUnits} units left, ${laptop.topMaskUnits} top)`);
    expect(largeTerminal.leftMaskUnits > NO_MASK_UNITS && largeTerminal.topMaskUnits > NO_MASK_UNITS,
        `a terminal larger than the arena frames it (${largeTerminal.leftMaskUnits} columns left, ${largeTerminal.topMaskUnits} rows top)`);
    const smallExpected = scaledEnemyCount(smallTerminal.unscaledEnemyCount, smallTerminal.enemyCountScale);
    expect(smallTerminal.widthUnits < reference.widthUnits && smallTerminal.heightUnits < reference.heightUnits && smallTerminal.enemyCountScale < FULL_ARENA_SCALE
        && smallTerminal.waveEnemyTarget === smallExpected && smallTerminal.waveEnemyTarget < reference.waveEnemyTarget && smallTerminal.leftMaskUnits === NO_MASK_UNITS,
        `an 80x24 terminal plays the arena it has with fewer enemies (${describeArena(smallTerminal)}, expected ${smallExpected}, x${smallTerminal.enemyCountScale.toFixed(UNIT_DECIMALS)})`);
}

async function startPadWorld(): Promise<{world: DebugWorld, driver: SwarmDriver, platform: MemoryPlatform, screen: TerminalScreen}> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        hostCommands.drain();
    });
    driver.step(SETTLE_FRAMES);
    driver.connectPad();
    return {world, driver, platform, screen};
}

async function runPadBindings(): Promise<void> {
    log("--- Swarm pad bindings");
    const {world, driver, platform, screen} = await startPadWorld();
    const state = driver.state, config = world.resources.get(SwarmConfig), hints = config.hud.hints, quitConfirm = config.hud.quitConfirm;
    const emptyPadHints = Object.entries(hints).filter(([, hint]) => (hint as HintText).pad === "").map(([action]) => action);
    expect(emptyPadHints.length === 0, `every control hint has pad text (${emptyPadHints.join(", ") || "none empty"})`);
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(titleMenuOf(world).scores === TitleScores.Solo && hudRootEnabled(world) && screen.text().includes(hints.nextHighScores.pad.trim()),
        `Select on the title shows the next high-score table, names itself ("${hints.nextHighScores.pad.trim()}") and keeps the HUD`);
    driver.tapPad(GamepadButton.Select);
    driver.step();
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(titleMenuOf(world).scores === TitleScores.Hidden && screen.text().includes(hints.quitFromTitle.pad.trim()),
        `two more Selects return to the controls, which name the pad's quit ("${hints.quitFromTitle.pad.trim()}")`);
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    expect(settingsMenuOpen(world), "North on the title opens the settings");
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(!settingsMenuOpen(world) && !quitConfirmArmed(world) && platform.quitCount === 0, "East closes the settings without arming the quit");
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    expect(!settingsMenuOpen(world), "North closes the settings it opened");
    const titleQuitPrompt = formatHudLines(quitConfirm.titlePromptLines, {back: hints.back.pad}).join(LINE_BREAK).trim();
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(quitConfirmArmed(world) && screen.text().includes(titleQuitPrompt) && platform.quitCount === 0, `East on the title asks to confirm ("${titleQuitPrompt}") instead of quitting`);
    driver.step(Math.ceil(quitConfirm.windowMs / FRAME_MS) + EXTRA_FRAME);
    expect(!quitConfirmArmed(world) && screen.text().includes(`press ${hints.start.pad} to start`) && platform.quitCount === 0,
        `the quit prompt lapses after ${quitConfirm.windowMs} ms and the start prompt returns`);

    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    const hiddenBySelect = !hudRootEnabled(world);
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(hiddenBySelect && hudRootEnabled(world), "Select in game hides the HUD and shows it again");
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(!quitConfirmArmed(world) && platform.quitCount === 0, "East during play never arms the quit");
    state.lives = LAST_LIFE;
    driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes(hints.quit.pad.trim()), `the game over prompt names the pad's quit ("${hints.quit.pad.trim()}")`);
    const gameOverQuitPrompt = formatHudLines(quitConfirm.gameOverPromptLines, {back: hints.back.pad}).join(LINE_BREAK).trim();
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(quitConfirmArmed(world) && screen.text().includes(gameOverQuitPrompt) && platform.quitCount === 0, `East at game over asks to confirm ("${gameOverQuitPrompt}")`);
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(platform.quitCount === 1, "a second East at game over quits");
    world.stop();

    const title = await startPadWorld();
    title.driver.tapPad(GamepadButton.East);
    title.driver.step();
    title.driver.tapPad(GamepadButton.East);
    title.driver.step();
    expect(title.platform.quitCount === 1, "two East presses on the title quit");
    title.world.stop();
}

async function runHintDevices(): Promise<void> {
    log("--- Swarm hints follow the last device");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
    });
    const state = driver.state, hints = world.resources.get(SwarmConfig).hud.hints;
    const keyPrompt = `press ${hints.start.keys} to start`, padPrompt = `press ${hints.start.pad} to start`;
    const showsKeyTitle = () => screen.text().includes(keyPrompt) && screen.text().includes(hints.move.keys) && !screen.text().includes(padPrompt);
    const showsPadTitle = () => screen.text().includes(padPrompt) && screen.text().includes(hints.move.pad) && !screen.text().includes(keyPrompt);

    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), `the title starts with key hints ("${keyPrompt}", ${hints.move.keys})`);
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), "connecting a pad without pressing anything keeps the key hints");
    driver.tiltStick(GamepadAxis.LeftX, HINT_STICK_DRIFT);
    driver.step(SETTLE_FRAMES);
    driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), `left stick drift of ${HINT_STICK_DRIFT} under the deadzone keeps the key hints`);
    driver.tapPad(GamepadButton.RightStick);
    driver.step(SETTLE_FRAMES);
    expect(showsPadTitle() && screen.text().includes(hints.shipSelect.pad) && screen.text().includes(hints.menuKeys.pad) && !screen.text().includes(hints.menuKeys.keys),
        `a pad button press switches the title to pad hints ("${padPrompt}", ${hints.move.pad}, ${hints.shipSelect.pad}, ${hints.menuKeys.pad} instead of ${hints.menuKeys.keys})`);
    driver.tap(Key.Z);
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), "a key press switches the title back to key hints");

    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [...HINT_AUGMENT_CHOICES];
    driver.step(SETTLE_FRAMES);
    const padPick = `press ${hints.firstAugment.pad}, ${hints.secondAugment.pad} or ${hints.thirdAugment.pad}`;
    const keyPick = `press ${hints.firstAugment.keys}, ${hints.secondAugment.keys} or ${hints.thirdAugment.keys}`;
    expect(screen.text().includes(padPick) && screen.text().includes(`[${hints.firstAugment.pad}]`) && screen.text().includes(`[${hints.skip.pad}]`),
        `after the pad's Start the augment banner names pad buttons ("${padPick}", [${hints.firstAugment.pad}], [${hints.skip.pad}])`);
    driver.tap(Key.Z);
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes(keyPick) && screen.text().includes(`[${hints.firstAugment.keys}]`) && screen.text().includes(`[${hints.skip.keys}]`),
        `a key press switches the augment banner back to keys ("${keyPick}")`);
    world.stop();
}

async function main(): Promise<void> {
    await runOnCells();
    await runWithPad();
    await runPauseAndRunOptions();
    await runOnPixels();
    await runArenaSizes();
    await runHintDevices();
    await runPadBindings();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(gamepadChannelWarnings.length === 0, `no gamepad host command warning logged${gamepadChannelWarnings.length > 0 ? ": " + gamepadChannelWarnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} swarm integration failures`);
        process.exit(1);
    }
    log("swarm integration test OK");
}

void main();
