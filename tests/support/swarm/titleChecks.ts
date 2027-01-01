import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Input, Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../../src/engine/input";
import {expect} from "./report";
import {FIRST_SHIP_MODEL, Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {ShipPreviewImages} from "../../../demo/swarm/scripts/ui/title/shipPreview";
import {SwarmTitleAction, SwarmTitleButton} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {shipStatFractions} from "../../../demo/swarm/scripts/ui/title/titleText";
import {filledColumns, nodeText, shipSelectionOf, shownStatColumns} from "./hudNodes";
import type {ShipModel} from "../../../demo/swarm/generated/resources";
import {TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";
import {SceneLoader} from "../../../src/engine/scene";
import {NOT_IN_TREE, UiFocus, UiImage, UiRect, UiTreeIndex} from "../../../src/engine/ui";
import {HALF} from "../../../src/engine/math/units";
import {Sprite} from "../../../src/engine/rendering/2d";
import {pendingWorkSettled} from "../demoFrameHashScripts";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {SwarmDriver} from "./driver";
import {DIFFICULTY_COUNT, EASY_DIFFICULTY, HARD_DIFFICULTY, NO_KEYS, RESTART_FRAMES, SETTLE_FRAMES, UNSCALED} from "./testConstants";
import {choosePauseAction, openPauseMenu} from "./pauseChecks";

const MAX_SCENE_FRAMES = 30;
const MAX_TITLE_ENTRIES = Object.keys(SwarmTitleAction).length;
const SHIP_MODEL_COUNT = 3;
const SECOND_SHIP_MODEL = FIRST_SHIP_MODEL + 1;
const NORMAL_DIFFICULTY = 0;

function shipPreviewImage(world: DebugWorld): SpriteImage | undefined {
    const preview = shipSelectionOf(world)?.shipPreview;
    return preview === undefined ? undefined : world.entityManager.getComponent<UiImage>(preview, UiImage)?.image;
}

function enlargedPreviewOf(world: DebugWorld, config: SwarmConfig, model: ShipModel): SpriteImage | undefined {
    const sprite = model.sprite;
    return sprite === undefined ? undefined : world.resources.getOrCreate(ShipPreviewImages).enlargedOf(sprite, config.hud.title.shipPreviewScale);
}

function statColumnsOf(world: DebugWorld, config: SwarmConfig, model: ShipModel): readonly number[] {
    const nodes = shipSelectionOf(world), {lives, speed, fireRate, bomb} = shipStatFractions(config, model);
    return nodes === undefined ? [] : [lives, speed, fireRate, bomb].map(fraction => filledColumns(world, nodes.statTrack, fraction));
}

function describesShip(world: DebugWorld, config: SwarmConfig, model: ShipModel): boolean {
    const nodes = shipSelectionOf(world);
    return nodes !== undefined && nodeText(world, nodes.shipText) === model.description && shownStatColumns(world).join() === statColumnsOf(world, config, model).join();
}

export function titleButtonOf(world: DebugWorld, action: SwarmTitleAction): Entity {
    const query = new EntityQuery(world, [SwarmTitleButton]), found: Entity[] = [];
    query.stream({read: {button: SwarmTitleButton}}, {includeEntity: true, includeDisabled: true}).forEach(({entity, button}) => {
        if (button.action === action) found.push(entity);
    });
    query.dispose();
    if (found.length !== 1) throw new Error(`expected one title ${action} entry, found ${found.length}`);
    return found[0];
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

export function pressPointerAt(world: DebugWorld, driver: SwarmDriver, x: number, y: number, pointerKind: PointerKind): void {
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "pointerMove", x, y, pointerKind, ...NO_MODIFIERS});
    input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, pointerKind, ...NO_MODIFIERS});
    driver.step();
    input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, pointerKind, ...NO_MODIFIERS});
    driver.step(SETTLE_FRAMES);
}

export function pressTitleEntry(world: DebugWorld, driver: SwarmDriver, action: SwarmTitleAction, pointerKind: PointerKind): void {
    const entry = titleButtonOf(world, action), rect = world.entityManager.getComponent<UiRect>(entry, UiRect), tree = world.resources.get(UiTreeIndex);
    const node = tree.indexOf(entry);
    if (rect === undefined || node === NOT_IN_TREE) throw new Error(`the title ${action} entry is not laid out`);
    const scale = tree.scaleOf(node);
    pressPointerAt(world, driver, (rect.x + rect.width * HALF) * scale, (rect.y + rect.height * HALF) * scale, pointerKind);
}

export function focusTitleEntry(world: DebugWorld, driver: SwarmDriver, action: SwarmTitleAction): boolean {
    const wanted = titleButtonOf(world, action), focus = world.resources.getOrCreate(UiFocus);
    for (let press = 0; press < MAX_TITLE_ENTRIES && focus.focused !== wanted; press++) {
        driver.tap(Key.Down);
        driver.step();
    }
    return focus.focused === wanted;
}

export function chooseTitleDifficulty(world: DebugWorld, driver: SwarmDriver, difficulty: number): void {
    const options = world.resources.get(SwarmRunOptions);
    focusTitleEntry(world, driver, SwarmTitleAction.Difficulty);
    for (let press = 0; press < DIFFICULTY_COUNT && options.difficulty !== difficulty; press++) {
        driver.tap(Key.D);
        driver.step();
    }
    focusTitleEntry(world, driver, SwarmTitleAction.Play);
}

export function checkTitleSelection(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const options = world.resources.get(SwarmRunOptions), models = config.shipModels, difficulties = config.difficulties;
    const lastModel = models.length - 1;
    const shows = (model: number, difficulty: number) => options.ship === model && options.difficulty === difficulty
        && screenText().includes(`< ${models[model].name} >`) && describesShip(world, config, models[model])
        && screenText().includes(`< ${difficulties[difficulty].name} >`) && shipPreviewImage(world) === enlargedPreviewOf(world, config, models[model]);
    expect(models.length === SHIP_MODEL_COUNT && difficulties.length === DIFFICULTY_COUNT && shows(FIRST_SHIP_MODEL, NORMAL_DIFFICULTY),
        `the title screen shows the ${models[FIRST_SHIP_MODEL].name} with its enlarged sprite, stat bars and description, and ${difficulties[NORMAL_DIFFICULTY].name} difficulty`);
    const preview = shipPreviewImage(world), sprite = models[FIRST_SHIP_MODEL].sprite, scale = config.hud.title.shipPreviewScale;
    expect(preview !== undefined && sprite !== undefined && scale > UNSCALED && preview.sizeX === sprite.sizeX * scale && preview.sizeY === sprite.sizeY * scale,
        `the ship preview is the ship sprite enlarged ${scale} times (${preview?.sizeX}x${preview?.sizeY} from ${sprite?.sizeX}x${sprite?.sizeY})`);
    const distinctStats = new Set(models.map(model => statColumnsOf(world, config, model).join(" ")));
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
    driver.tap(Key.W);
    driver.step();
    driver.tap(Key.D);
    driver.step();
    expect(shows(FIRST_SHIP_MODEL, HARD_DIFFICULTY), `Right wraps to the ${models[FIRST_SHIP_MODEL].name}, and W then D move up to the difficulty row and select ${difficulties[HARD_DIFFICULTY].name}`);
    driver.tap(Key.A);
    driver.step();
    driver.tap(Key.S);
    driver.step();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadRight);
    driver.step();
    driver.tapPad(GamepadButton.DPadUp);
    driver.step();
    driver.tapPad(GamepadButton.DPadRight);
    driver.step();
    expect(shows(SECOND_SHIP_MODEL, HARD_DIFFICULTY), "the pad's d-pad cycles the ship, moves up to the difficulty row and cycles the difficulty too");
    driver.tapPad(GamepadButton.DPadLeft);
    driver.step();
    driver.tapPad(GamepadButton.DPadLeft);
    driver.step();
    expect(shows(SECOND_SHIP_MODEL, EASY_DIFFICULTY), `one step left of ${difficulties[NORMAL_DIFFICULTY].name} is ${difficulties[EASY_DIFFICULTY].name}`);
    driver.tapPad(GamepadButton.DPadRight);
    driver.step();
    driver.tapPad(GamepadButton.DPadDown);
    driver.step();
    driver.tapPad(GamepadButton.DPadLeft);
    driver.step();
    expect(shows(FIRST_SHIP_MODEL, NORMAL_DIFFICULTY), "the d-pad steps back to the default difficulty, down to PLAY and back to the default ship");
}
