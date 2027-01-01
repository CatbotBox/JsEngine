import {App} from "../../../src/engine/core";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {Key, NO_MODIFIERS} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {particleSpots} from "../../support/particleSpots";
import {expect, finishSwarmTest, gamepadChannelWarningCount, log} from "../../support/swarm/report";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import type {VariedSound} from "../../../demo/swarm/generated/resources";
import {SWARM_PERF_WAVE} from "../../support/swarm/perfLoad";
import {MAX_HIT_SOUNDS_PER_FRAME} from "../../../demo/swarm/scripts/audio/sounds";
import {shockwaveFor} from "../../../demo/swarm/scripts/fx/effects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {rampStepsAt, waveCurveValueAt} from "../../../demo/swarm/scripts/waves/waveCurves";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {CORE_SOUND_FILES, describeCommands, SOUND_VARIANT_FILES, SwarmHostCommandLog, UNMATCHED_CLIP} from "../../support/swarm/hostCommandLog";
import {DESKTOP_WINDOW, reportHostWindow} from "../../support/hostWindow";
import {EXTRA_FRAME, FRAME_MS, LAST_LIFE, MS_DECIMALS, NO_KEYS, NO_PLAYS, ONE_PLAY, ONE_SHOCKWAVE, RESTART_FRAMES, SAFE_LIVES, SECOND_TO_LAST_LIFE, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";
import {checkAugments, checkWeaponAugments, closeTo} from "../../support/swarm/augmentChecks";
import {checkEnemyBehaviours} from "../../support/swarm/enemyChecks";
import {checkGameFeel, checkGameOverSummary} from "../../support/swarm/feelChecks";
import {checkBosses} from "../../support/swarm/bossChecks";
import {describeStepTimes, median, prepareSwarmWithoutBosses, sampleBossWave, stepTimesMs} from "../../support/swarm/perfChecks";
import {pauseMenuOpen} from "../../support/swarm/pauseChecks";

const MIN_BOMB_TARGETS = 3;
const SECOND_WAVE = 2;
const PERF_MIN_WAVE_ENEMIES = 2000;
const PERF_SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const PERF_MIN_ENEMIES_ALIVE = 1000;
const WAVE_10_STEP_BUDGET_MS = 50;
const FIRST_WAVE_START_PLAYS = 1;
const SECOND_WAVE_START_PLAYS = 2;
const NO_GAMEPAD_COMMANDS = 0;
const HIDDEN_OPACITY = 0;
const HEARTBEAT_CHECK_INVULNERABLE_MS = 5000;
const NOT_INVULNERABLE_MS = 0;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const UNJITTERED = 1;
const JITTER_TOLERANCE = 1e-9;
const MIN_PLAYS_FOR_EVERY_VARIANT = 30;
const SINGLE_VALUE = 1;
const VARIED_SOUNDS = [
    ["shoot.wav", (config: SwarmConfig) => config.sounds.shoot],
    ["hit.wav", (config: SwarmConfig) => config.sounds.hit],
    ["enemyShot.wav", (config: SwarmConfig) => config.sounds.enemyShot],
    ["burst.wav", (config: SwarmConfig) => config.sounds.burst],
] as const satisfies readonly (readonly [string, (config: SwarmConfig) => VariedSound])[];

function withinJitter(value: number, fraction: number): boolean {
    return Math.abs(value - UNJITTERED) <= fraction + JITTER_TOLERANCE;
}

function checkSoundVariation(config: SwarmConfig, audio: SwarmHostCommandLog): void {
    for (const [file, soundOf] of VARIED_SOUNDS) {
        const sound = soundOf(config), plays = audio.playsOf(file);
        const files = new Set(plays.map(play => play.file)), rates = new Set(plays.map(play => play.rate)), gains = new Set(plays.map(play => play.gain));
        const variants = [file, ...SOUND_VARIANT_FILES.get(file) ?? []];
        const described = `${plays.length} plays of ${[...files].join(", ")}, rates ${Math.min(...rates).toFixed(3)}..${Math.max(...rates).toFixed(3)}, gains ${Math.min(...gains).toFixed(3)}..${Math.max(...gains).toFixed(3)}`;
        expect(plays.length > NO_PLAYS && plays.every(play => withinJitter(play.rate, sound.pitchJitterFraction) && withinJitter(play.gain, sound.volumeJitterFraction)),
            `${file} plays within its pitch ±${sound.pitchJitterFraction} and volume ±${sound.volumeJitterFraction} (${described})`);
        expect(sound.clips.length === variants.length && (plays.length < MIN_PLAYS_FOR_EVERY_VARIANT || (variants.every(variant => files.has(variant)) && rates.size > SINGLE_VALUE && gains.size > SINGLE_VALUE)),
            `${file} picks among its ${variants.length} variants with a different pitch and volume per play (${described})`);
    }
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
    reportHostWindow(world, DESKTOP_WINDOW);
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
    const titleMusic = audio.playsOf("musicTitle.ogg");
    expect(audio.playCount() === ONE_PLAY && titleMusic.length === ONE_PLAY && titleMusic[0].loop, `the title screen plays only the looping title music (${audio.playCount()} plays)`);

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Playing, `Enter starts a game (${state.phase})`);
    expect(state.score === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        `a new game starts at score 0, wave 1, ${startLives} lives, ${startBombs} bombs`);
    expect(screen.text().includes(`SCORE 0   WAVE 1   LIVES ${startLives}   BOMBS ${startBombs}`), "the HUD shows score, wave, lives and bombs");
    const musicPlays = audio.playsOf("musicGameplay.ogg");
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
    expect(particleSpots(world, config.effects.shipHit).length > 0, "losing a life plays the ship hit animation");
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
    expect(particleSpots(world, baseShockwave.effect).length === ONE_SHOCKWAVE, `the bomb plays the ${baseShockwave.radiusUnits}-unit shockwave for its ${bombRadiusUnits}-unit radius`);
    const animationsFinished = driver.runUntil(() => driver.particleCount() === 0, () => driver.hold(NO_KEYS));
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
    expect(driver.enemyCount() === 0 && driver.bulletCount() === 0 && driver.sparkCount() === 0 && driver.shockwaveCount() === 0 && driver.particleCount() === 0,
        "restarting cleared every enemy, bullet, spark, shockwave and effect");
    const musicAfterRestart = audio.playsOf("musicGameplay.ogg");
    expect(musicAfterRestart.length === ONE_PLAY && !audio.isStopped(musicAfterRestart[0].voice), "a quick restart fades the still-fading gameplay music back in instead of restarting it");
    const loaded = audio.loadedFiles();
    expect(!loaded.includes(UNMATCHED_CLIP) && CORE_SOUND_FILES.every(file => loaded.includes(file)),
        `every LOAD_CLIP carries the bytes of a swarm sound file, and each file was loaded (${loaded.join(", ")})`);

    checkAugments(world, driver, config, () => screen.text());
    checkWeaponAugments(world, driver, config, () => screen.text());
    await checkEnemyBehaviours(world, driver, config, audio);
    checkGameFeel(world, driver, config, () => screen.text());
    checkGameOverSummary(world, driver, config, () => screen.text());
    checkBosses(world, driver, config, audio, () => screen.text());
    checkSoundVariation(config, audio);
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
    expect(screen.text().includes(`WAVE ${SWARM_PERF_WAVE}`) && screen.text().includes("ENEMIES ") && !screen.text().includes("FPS"), "the HUD shows the wave and the enemy count, without the frame rate, during the swarm");

    driver.hold(NO_KEYS);
    driver.tap(Key.Escape);
    driver.step();
    expect(platform.quitCount === 0 && pauseMenuOpen(world) && state.paused, "Esc during play opens the pause menu instead of quitting");
    driver.tap(Key.C, CTRL);
    driver.step();
    expect(platform.quitCount === 1, "Ctrl+C quits from the pause menu");
    expect(audio.gamepadCommandCount() === NO_GAMEPAD_COMMANDS,
        `the keyboard-only run, which lost lives and dropped a bomb, records no gamepad command (${describeCommands(audio.gamepadCommandsSince(NO_GAMEPAD_COMMANDS))})`);
    expect(gamepadChannelWarningCount() === 0, `the keyboard-only run logs no gamepad host command warning (${gamepadChannelWarningCount()})`);
    expect(audio.playsOf("unlock.wav").length >= ONE_PLAY, `reaching wave 5 from wave 1 plays the unlock fanfare (${audio.playsOf("unlock.wav").length})`);
    expect(audio.mostPlaysInOneFrameOf("uiConfirm.wav") <= ONE_PLAY && audio.mostPlaysInOneFrameOf("uiNavigate.wav") <= ONE_PLAY && audio.mostPlaysInOneFrameOf("augmentOffered.wav") <= ONE_PLAY,
        "each cue sound plays at most once per frame");
}

async function main(): Promise<void> {
    await runOnCells();
    finishSwarmTest("swarm playthrough");
}

void main();
