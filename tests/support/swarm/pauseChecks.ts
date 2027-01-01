import type {DebugWorld} from "../../../src/engine/core";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {GamepadButton, Key} from "../../../src/engine/input";
import {particleSpots} from "../particleSpots";
import {expect} from "./report";
import {Bullet} from "../../../demo/swarm/scripts/combat/combatComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmSettingsMenu} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {UiFocus} from "../../../src/engine/ui";
import {SwarmDriver} from "./driver";
import {countOf, positionsOf} from "./entities";
import {FIRE_FRAMES, MIN_PAUSE_ENEMIES, NO_ENEMIES, NO_KEYS, RESTART_FRAMES, SAFE_LIVES, SETTLE_FRAMES} from "./testConstants";

const PAUSE_BUTTON_COUNT = Object.keys(SwarmPauseAction).length;
const SHARDS_LAYER = 1;
const PAUSE_TITLE = "P A U S E D";
const PAUSE_FREEZE_FRAMES = 30;
const RESUME_FRAMES = 10;
const MENU_SWAP_FRAMES = 6;
const SCORE_BEFORE_RESTART = 1234;

function simulationSnapshot(world: DebugWorld, driver: SwarmDriver): string {
    const state = driver.state, ship = driver.ship();
    return JSON.stringify({
        enemies: positionsOf(world, Enemy), bullets: positionsOf(world, Bullet), explosions: particleSpots(world, world.resources.get(SwarmConfig).effects.enemyExplosion, SHARDS_LAYER),
        intermissionRemainingMs: state.intermissionRemainingMs, spawnBudget: state.spawnBudget, waveEnemiesSpawned: state.waveEnemiesSpawned,
        runTimeMs: state.runTimeMs, comboRemainingMs: state.comboRemainingMs, shipX: ship.xUnits, shipY: ship.yUnits,
        fireCooldownMs: ship.fireCooldownMs, invulnerableRemainingMs: ship.invulnerableRemainingMs,
    });
}

export function pauseMenuOpen(world: DebugWorld): boolean {
    return countOf(world, SwarmPauseMenu) > NO_ENEMIES;
}

export function settingsMenuOpen(world: DebugWorld): boolean {
    return countOf(world, SwarmSettingsMenu) > NO_ENEMIES;
}

function focusedPauseAction(world: DebugWorld): SwarmPauseAction | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (!world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<SwarmPauseButton>(focused, SwarmPauseButton)?.action;
}

export function choosePauseAction(world: DebugWorld, driver: SwarmDriver, action: SwarmPauseAction): boolean {
    for (let press = 0; press < PAUSE_BUTTON_COUNT && focusedPauseAction(world) !== action; press++) {
        driver.tap(Key.Down);
        driver.step();
    }
    const focused = focusedPauseAction(world) === action;
    driver.tap(Key.Enter);
    driver.step();
    return focused;
}

export function openPauseMenu(driver: SwarmDriver): void {
    driver.tap(Key.Escape);
    driver.step(SETTLE_FRAMES);
}

export function checkPauseFreezes(world: DebugWorld, driver: SwarmDriver, platform: MemoryPlatform, screenText: () => string): string {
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

export function checkSettingsFromPause(world: DebugWorld, driver: SwarmDriver, frozen: string): void {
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

export function checkResume(world: DebugWorld, driver: SwarmDriver): void {
    const state = driver.state;
    driver.tap(Key.Escape);
    driver.step();
    const resumed = simulationSnapshot(world, driver);
    driver.step(RESUME_FRAMES);
    expect(!pauseMenuOpen(world) && !state.paused && simulationSnapshot(world, driver) !== resumed, "Esc in the pause menu resumes and the swarm moves again");
}

export function checkPadPause(world: DebugWorld, driver: SwarmDriver): void {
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

export function checkRestartFromPause(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const state = driver.state;
    state.score = SCORE_BEFORE_RESTART;
    openPauseMenu(driver);
    const chosen = choosePauseAction(world, driver, SwarmPauseAction.Restart);
    driver.step(RESTART_FRAMES);
    expect(chosen && state.phase === SwarmPhase.Playing && state.score === 0 && state.wave === config.waves.firstWave && !state.paused && !pauseMenuOpen(world) && driver.enemyCount() === 0,
        `RESTART RUN starts a fresh run (${state.phase}, score ${state.score}, wave ${state.wave}, ${driver.enemyCount()} enemies)`);
}
