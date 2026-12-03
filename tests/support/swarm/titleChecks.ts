import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {expect} from "./report";
import {FIRST_SHIP_MODEL, Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmHud} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/config";
import {ShipPreviewImages} from "../../../demo/swarm/scripts/ui/title/shipPreview";
import {shipStatsText} from "../../../demo/swarm/scripts/ui/title/titleText";
import type {ShipModel} from "../../../demo/swarm/generated/config";
import {TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";
import {SceneLoader} from "../../../src/engine/scene";
import {UiImage} from "../../../src/engine/ui";
import {Sprite} from "../../../src/engine/rendering/2d";
import {pendingWorkSettled} from "../demoFrameHashScripts";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {SwarmDriver} from "./driver";
import {DIFFICULTY_COUNT, HARD_DIFFICULTY, NO_KEYS, RESTART_FRAMES, SETTLE_FRAMES, UNSCALED} from "./testConstants";
import {choosePauseAction, openPauseMenu} from "./pauseChecks";

const MAX_SCENE_FRAMES = 30;
const SHIP_MODEL_COUNT = 3;
const SECOND_SHIP_MODEL = FIRST_SHIP_MODEL + 1;
const NORMAL_DIFFICULTY = 0;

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

export function shipSpriteImage(world: DebugWorld): SpriteImage | undefined {
    const query = new EntityQuery(world, [Ship, Sprite]);
    const image = query.tryGetSingleton({sprite: Sprite})?.sprite.image;
    query.dispose();
    return image;
}

function activeScenePath(world: DebugWorld): string | undefined {
    return world.resources.get(SceneLoader).active()?.path;
}

export async function startRunFromTitle(driver: SwarmDriver): Promise<void> {
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.step(RESTART_FRAMES);
}

export async function quitToTitle(world: DebugWorld, driver: SwarmDriver): Promise<boolean> {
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

export function checkTitleSelection(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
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
