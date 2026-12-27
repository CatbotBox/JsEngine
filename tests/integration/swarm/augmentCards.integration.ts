import {App} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {UiRect, UiText} from "../../../src/engine/ui";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {MemoryPixelPresenter} from "../../../src/backends/pixels";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import type {AugmentConfig} from "../../../demo/swarm/generated/config";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {SwarmAugmentCard, SwarmAugmentChoice} from "../../../demo/swarm/scripts/ui/hud/hudPanelComponents";
import {pixelsPerColumnIn, screenSpaceOf} from "../../../demo/swarm/scripts/ui/look/uiSpace";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {hudOf, nodeColumns, nodeText} from "../../support/swarm/hudNodes";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {CHOICE_KEYS, FIRST_CHOICE_NUMBER, KEEP_LAST_FRAME, NO_KEYS, ONE_PICK, SAFE_LIVES, SETTLE_FRAMES} from "../../support/swarm/testConstants";

const EDITOR_PANEL: PixelPresenterSize = {widthPx: 494, heightPx: 550};
const SMALL_WINDOW: PixelPresenterSize = {widthPx: 620, heightPx: 560};
const DESKTOP: PixelPresenterSize = {widthPx: 1280, heightPx: 720};
const UPRIGHT_PHONE: PixelPresenterSize = {widthPx: 390, heightPx: 844};
const SHORT_PHONE_ABOVE_TOUCH_CONTROLS: PixelPresenterSize = {widthPx: 360, heightPx: 402};
const PHONE_BETWEEN_TOUCH_CONTROLS: PixelPresenterSize = {widthPx: 570, heightPx: 390};
const STANDARD_TERMINAL = {columns: 80, rows: 24};
const WIDE_TERMINAL = {columns: 120, rows: 40};
const NARROW_TERMINAL = {columns: 70, rows: 30};
const CHOICE_PAD_BUTTONS: readonly GamepadButton[] = [GamepadButton.West, GamepadButton.North, GamepadButton.East];
const OWNED_PICKS = 12;
const ROUNDING_COLUMNS = 0.01;
const SCREEN_EDGE = 0;
const WORD_BREAK = /\s+/;

enum CardPlacement {
    SideBySide = "side by side",
    List = "in a list",
}

interface SwarmRun {
    readonly label: string;
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
}

interface ExpectedCards {
    readonly placement: CardPlacement;
    readonly cardColumns: number;
}

async function playingRun(label: string, world: DebugWorld, afterStep: () => void): Promise<SwarmRun> {
    const driver = new SwarmDriver(world, afterStep), state = driver.state;
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    return {label, world, driver};
}

async function runInWindow(size: PixelPresenterSize): Promise<SwarmRun> {
    const presenter = new MemoryPixelPresenter(size), world = new App({platform: projectPlatform()}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    return playingRun(`${size.widthPx}x${size.heightPx} px`, world, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
}

async function runInTerminal(size: {columns: number, rows: number}): Promise<SwarmRun> {
    const terminal = new MemoryTerminal(size), world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    return playingRun(`${size.columns}x${size.rows} cells`, world, () => terminal.clear());
}

function augmentsOf(world: DebugWorld): readonly AugmentConfig[] {
    return world.resources.get(SwarmConfig).augments.list;
}

function offer({world, driver}: SwarmRun, choices: readonly number[]): void {
    driver.state.phase = SwarmPhase.Choosing;
    driver.state.augmentPicks = augmentsOf(world).map(() => OWNED_PICKS);
    driver.state.augmentChoices = [...choices];
    driver.step(SETTLE_FRAMES);
}

function everyOffer(world: DebugWorld): readonly (readonly number[])[] {
    const augments = augmentsOf(world), offered = world.resources.get(SwarmConfig).augments.choices;
    return Array.from({length: Math.ceil(augments.length / offered)}, (_, offer) => Array.from({length: offered}, (_, choice) => (offer * offered + choice) % augments.length));
}

function choiceNodes(world: DebugWorld): SwarmAugmentChoice {
    return world.entityManager.getComponent<SwarmAugmentChoice>(hudOf(world)!.augmentChoice, SwarmAugmentChoice)!;
}

function cardsOf(world: DebugWorld): readonly Entity[] {
    const {first, second, third} = choiceNodes(world);
    return [first, second, third];
}

function rectOf(world: DebugWorld, node: Entity): UiRect {
    return world.entityManager.getComponent<UiRect>(node, UiRect)!;
}

function holds(outer: UiRect, inner: UiRect): boolean {
    return inner.x >= outer.x - ROUNDING_COLUMNS && inner.y >= outer.y - ROUNDING_COLUMNS
        && inner.x + inner.width <= outer.x + outer.width + ROUNDING_COLUMNS && inner.y + inner.height <= outer.y + outer.height + ROUNDING_COLUMNS;
}

function panelIsOnScreen(world: DebugWorld): boolean {
    const {hud, augmentChoice} = hudOf(world)!, {x, y, width, height} = rectOf(world, augmentChoice), screen = screenSpaceOf(world);
    const scale = pixelsPerColumnIn(world, augmentChoice) / pixelsPerColumnIn(world, hud);
    return x >= SCREEN_EDGE && y >= SCREEN_EDGE && (x + width) * scale <= screen.columns + ROUNDING_COLUMNS && (y + height) * scale <= screen.rows + ROUNDING_COLUMNS;
}

function placementOf(world: DebugWorld): CardPlacement | undefined {
    const [first, second, third] = cardsOf(world).map(card => rectOf(world, card));
    if (first.y === second.y && second.y === third.y && first.x + first.width <= second.x && second.x + second.width <= third.x) return CardPlacement.SideBySide;
    if (first.x === second.x && second.x === third.x && first.y + first.height <= second.y && second.y + second.height <= third.y) return CardPlacement.List;
    return undefined;
}

function cardTextNodes(world: DebugWorld, card: Entity): readonly Entity[] {
    const {key, name, owned, upside, downside} = world.entityManager.getComponent<SwarmAugmentCard>(card, SwarmAugmentCard)!;
    return [key, name, owned, upside, downside];
}

function widestUnbreakableColumns(world: DebugWorld, node: Entity): number {
    const text = nodeText(world, node), wraps = world.entityManager.getComponent<UiText>(node, UiText)!.wrap !== "none";
    return Math.max(...(wraps ? text.split(WORD_BREAK) : [text]).map(part => part.length));
}

function badlyPlacedTexts(world: DebugWorld): readonly string[] {
    const panel = rectOf(world, hudOf(world)!.augmentChoice);
    return cardsOf(world).flatMap(card => {
        const cardRect = rectOf(world, card), texts = cardTextNodes(world, card);
        const badTexts = texts.filter((node, index) => {
            const rect = rectOf(world, node), columnWidth = cardRect.width / nodeColumns(world, card), next = texts[index + 1];
            const overlapsNext = next !== undefined && rectOf(world, next).y !== rect.y && rect.y + rect.height > rectOf(world, next).y + ROUNDING_COLUMNS;
            return !holds(cardRect, rect) || overlapsNext || rect.width + ROUNDING_COLUMNS < widestUnbreakableColumns(world, node) * columnWidth;
        }).map(node => nodeText(world, node));
        return holds(panel, cardRect) ? badTexts : [...badTexts, "a card outside the panel"];
    });
}

function checkCards(run: SwarmRun, expected: ExpectedCards): void {
    const {label, world} = run;
    for (const choices of everyOffer(world)) {
        offer(run, choices);
        const names = choices.map(index => augmentsOf(world)[index].name).join(", "), columns = cardsOf(world).map(card => nodeColumns(world, card)), placement = placementOf(world);
        expect(placement === expected.placement && columns.every(width => width === expected.cardColumns),
            `${label} shows ${names} ${expected.placement}, ${expected.cardColumns} columns each (${placement}, ${columns.join(",")})`);
        const misplaced = badlyPlacedTexts(world);
        expect(misplaced.length === 0, `${label} keeps every text of ${names} whole and inside its card (${misplaced.join(" | ") || "all of them"})`);
        expect(panelIsOnScreen(world), `${label} keeps the panel with ${names} on the screen`);
    }
}

function checkPicks(run: SwarmRun): void {
    const {label, world, driver} = run, state = driver.state, choices = everyOffer(world)[0];
    driver.connectPad();
    const presses: readonly (readonly [string, (choice: number) => void])[] = [["key", choice => driver.tap(CHOICE_KEYS[choice])], ["pad button", choice => driver.tapPad(CHOICE_PAD_BUTTONS[choice])]];
    for (const [device, press] of presses) choices.forEach((augment, choice) => {
        offer(run, choices);
        const shownName = nodeText(world, world.entityManager.getComponent<SwarmAugmentCard>(cardsOf(world)[choice], SwarmAugmentCard)!.name);
        press(choice);
        driver.step();
        expect(shownName === augmentsOf(world)[augment].name && picksOf(state.augmentPicks, augment) === OWNED_PICKS + ONE_PICK,
            `${label}: ${device} ${choice + FIRST_CHOICE_NUMBER} picks card ${choice + FIRST_CHOICE_NUMBER} from the left, ${shownName}`);
    });
}

async function runCards(): Promise<void> {
    log("--- Swarm augment cards");
    const editorPanel = await runInWindow(EDITOR_PANEL), {rowCardColumns, narrowRow, stackCardColumns} = editorPanel.world.resources.get(SwarmConfig).hud.augmentChoice;
    const fullRow = {placement: CardPlacement.SideBySide, cardColumns: rowCardColumns}, narrow = {placement: CardPlacement.SideBySide, cardColumns: narrowRow.cardColumns};
    const list = {placement: CardPlacement.List, cardColumns: stackCardColumns};
    checkCards(editorPanel, narrow);
    checkPicks(editorPanel);
    editorPanel.world.stop();
    const others: readonly (readonly [() => Promise<SwarmRun>, ExpectedCards])[] = [
        [() => runInWindow(SMALL_WINDOW), narrow], [() => runInWindow(DESKTOP), fullRow], [() => runInWindow(UPRIGHT_PHONE), list],
        [() => runInWindow(SHORT_PHONE_ABOVE_TOUCH_CONTROLS), list], [() => runInWindow(PHONE_BETWEEN_TOUCH_CONTROLS), narrow],
        [() => runInTerminal(STANDARD_TERMINAL), narrow], [() => runInTerminal(WIDE_TERMINAL), fullRow], [() => runInTerminal(NARROW_TERMINAL), list],
    ];
    for (const [start, expected] of others) {
        const run = await start();
        checkCards(run, expected);
        run.world.stop();
    }
}

async function main(): Promise<void> {
    await runCards();
    finishSwarmTest("swarm augment cards");
}

void main();
