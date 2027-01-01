import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {coveredScreenEdgesOf, TextColor} from "../../../src/engine/rendering";
import type {UiRect} from "../../../src/engine/ui";
import {UiBox, uiBoxBorderColor, UiState, UiText} from "../../../src/engine/ui";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/resources";
import type {AugmentConfig} from "../../../demo/swarm/generated/resources";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {SwarmAugmentCard, SwarmAugmentChoice} from "../../../demo/swarm/scripts/ui/hud/hudPanelComponents";
import {pixelsPerColumnIn, screenSpaceOf} from "../../../demo/swarm/scripts/ui/look/uiSpace";
import {hudOf, nodeColumns, nodeText} from "../../support/swarm/hudNodes";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {
    DESKTOP, EDITOR_PANEL, LONG_PHONE, LONG_PHONE_COVERED_EDGES, PHONE_BETWEEN_TOUCH_CONTROLS, rectOf, runInTerminal, runInWindow, runWithCoveredEdges, SHORT_PHONE_ABOVE_TOUCH_CONTROLS, SMALL_WINDOW, UPRIGHT_PHONE,
} from "../../support/swarm/sizedRuns";
import type {SwarmDriver} from "../../support/swarm/driver";
import type {SwarmRun} from "../../support/swarm/sizedRuns";
import {centerOf, movePointer, pressPointer, releasePointer} from "../../support/uiPointer";
import {CHOICE_KEYS, FIRST_CHOICE, FIRST_CHOICE_NUMBER, ONE_PICK, SETTLE_FRAMES} from "../../support/swarm/testConstants";

const STANDARD_TERMINAL = {columns: 80, rows: 24};
const WIDE_TERMINAL = {columns: 120, rows: 40};
const NARROW_TERMINAL = {columns: 70, rows: 30};
const CHOICE_PAD_BUTTONS: readonly GamepadButton[] = [GamepadButton.West, GamepadButton.North, GamepadButton.East];
const OWNED_PICKS = 12;
const ROUNDING_COLUMNS = 0.01;
const WHOLE_SCREEN = 1;
const SCREEN_EDGE = 0;
const SCREEN_CORNER = {x: 0, y: 0};
const NO_STATE = 0;
const NO_PICKS = 0;
const NOTHING_PICKED = "0,0,0";
const LAST_CHOICE = 2;
const WORD_BREAK = /\s+/;

enum CardPlacement {
    SideBySide = "side by side",
    List = "in a list",
}

interface ExpectedCards {
    readonly placement: CardPlacement;
    readonly cardColumns: number;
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

function holds(outer: UiRect, inner: UiRect): boolean {
    return inner.x >= outer.x - ROUNDING_COLUMNS && inner.y >= outer.y - ROUNDING_COLUMNS
        && inner.x + inner.width <= outer.x + outer.width + ROUNDING_COLUMNS && inner.y + inner.height <= outer.y + outer.height + ROUNDING_COLUMNS;
}

function panelIsOnScreen(world: DebugWorld): boolean {
    const {hud, augmentChoice} = hudOf(world)!, {x, y, width, height} = rectOf(world, augmentChoice), screen = screenSpaceOf(world), {left, top, right, bottom} = coveredScreenEdgesOf(world);
    const scale = pixelsPerColumnIn(world, augmentChoice) / pixelsPerColumnIn(world, hud);
    return x * scale >= screen.columns * left - ROUNDING_COLUMNS && y * scale >= screen.rows * top - ROUNDING_COLUMNS
        && (x + width) * scale <= screen.columns * (WHOLE_SCREEN - right) + ROUNDING_COLUMNS && (y + height) * scale <= screen.rows * (WHOLE_SCREEN - bottom) + ROUNDING_COLUMNS;
}

function endsBefore(end: number, start: number): boolean {
    return end <= start + ROUNDING_COLUMNS;
}

function placementOf(world: DebugWorld): CardPlacement | undefined {
    const [first, second, third] = cardsOf(world).map(card => rectOf(world, card));
    if (first.y === second.y && second.y === third.y && endsBefore(first.x + first.width, second.x) && endsBefore(second.x + second.width, third.x)) return CardPlacement.SideBySide;
    if (first.x === second.x && second.x === third.x && endsBefore(first.y + first.height, second.y) && endsBefore(second.y + second.height, third.y)) return CardPlacement.List;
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
        expect(panelIsOnScreen(world), `${label} keeps the panel with ${names} on the uncovered part of the screen`);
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

function borderColorsOf(world: DebugWorld): readonly TextColor[] {
    const entities = world.entityManager;
    return cardsOf(world).map(card => uiBoxBorderColor(entities.getComponent<UiBox>(card, UiBox)!, entities.getComponent<UiState>(card, UiState)?.bits ?? NO_STATE));
}

function highlightedCards(world: DebugWorld): readonly number[] {
    const plain = world.entityManager.getComponent<UiBox>(cardsOf(world)[FIRST_CHOICE], UiBox)!.borderColor;
    return borderColorsOf(world).flatMap((color, choice) => color === plain ? [] : [choice]);
}

function pointAtCorner(world: DebugWorld, driver: SwarmDriver): void {
    movePointer(world, SCREEN_CORNER);
    driver.step(SETTLE_FRAMES);
}

function isChoosing(state: SwarmState): boolean {
    return state.phase === SwarmPhase.Choosing;
}

function checkPointerPicks(run: SwarmRun): void {
    const {label, world, driver} = run, state = driver.state, choices = everyOffer(world)[0];
    const picksNow = (): string => choices.map(augment => picksOf(state.augmentPicks, augment) - OWNED_PICKS).join();
    const onlyPick = (choice: number): string => choices.map((_, other) => other === choice ? ONE_PICK : NO_PICKS).join();
    for (const kind of [PointerKind.Mouse, PointerKind.Touch]) choices.forEach((_, choice) => {
        offer(run, choices);
        const point = centerOf(world, cardsOf(world)[choice]);
        pressPointer(world, point, kind);
        driver.step();
        const heldPicks = picksNow();
        releasePointer(world, point, kind);
        driver.step();
        expect(heldPicks === NOTHING_PICKED && picksNow() === onlyPick(choice) && state.phase === SwarmPhase.Playing,
            `${label}: a ${kind} press and release on card ${choice + FIRST_CHOICE_NUMBER} picks it, on release (${heldPicks} then ${picksNow()})`);
    });

    for (const kind of [PointerKind.Mouse, PointerKind.Touch]) {
        offer(run, choices);
        const point = centerOf(world, cardsOf(world)[FIRST_CHOICE]);
        state.phase = SwarmPhase.Playing;
        driver.step(SETTLE_FRAMES);
        pressPointer(world, point, kind);
        driver.step(SETTLE_FRAMES);
        offer(run, choices);
        releasePointer(world, point, kind);
        driver.step(SETTLE_FRAMES);
        const heldPicks = picksNow(), stillChoosing = isChoosing(state);
        pressPointer(world, point, kind);
        releasePointer(world, point, kind);
        driver.step();
        expect(stillChoosing && heldPicks === NOTHING_PICKED && picksNow() === onlyPick(FIRST_CHOICE),
            `${label}: a ${kind} press held since before the cards came picks nothing when it lifts, and the next one picks (${heldPicks} then ${picksNow()})`);
    }
}

function checkHover(run: SwarmRun): void {
    const {label, world, driver} = run, choices = everyOffer(world)[0];
    driver.tap(Key.Z);
    pointAtCorner(world, driver);
    offer(run, choices);
    const atRest = highlightedCards(world), hovered = choices.map((_, choice) => {
        movePointer(world, centerOf(world, cardsOf(world)[choice]));
        driver.step();
        return highlightedCards(world).join();
    });
    expect(atRest.length === 0 && hovered.join("|") === choices.map((_, choice) => choice).join("|"), `${label}: the card under the mouse is highlighted, and only that one (${hovered.join("|")})`);
    const lastPoint = centerOf(world, cardsOf(world)[LAST_CHOICE]);
    pressPointer(world, lastPoint, PointerKind.Touch);
    releasePointer(world, lastPoint, PointerKind.Touch);
    driver.step();
    offer(run, choices);
    expect(highlightedCards(world).length === 0, `${label}: after a tap the next offer highlights no card where the finger was`);
}

async function runCards(): Promise<void> {
    log("--- Swarm augment cards");
    const editorPanel = await runInWindow(EDITOR_PANEL), {rowCardColumns, narrowRow, stackCardColumns} = editorPanel.world.resources.get(SwarmConfig).hud.augmentChoice;
    const fullRow = {placement: CardPlacement.SideBySide, cardColumns: rowCardColumns}, narrow = {placement: CardPlacement.SideBySide, cardColumns: narrowRow.cardColumns};
    const list = {placement: CardPlacement.List, cardColumns: stackCardColumns};
    checkCards(editorPanel, narrow);
    checkPicks(editorPanel);
    checkPointerPicks(editorPanel);
    checkHover(editorPanel);
    editorPanel.world.stop();
    const others: readonly (readonly [() => Promise<SwarmRun>, ExpectedCards])[] = [
        [() => runInWindow(SMALL_WINDOW), narrow], [() => runInWindow(DESKTOP), fullRow], [() => runInWindow(UPRIGHT_PHONE), list],
        [() => runInWindow(SHORT_PHONE_ABOVE_TOUCH_CONTROLS), list], [() => runInWindow(PHONE_BETWEEN_TOUCH_CONTROLS), narrow], [() => runWithCoveredEdges(LONG_PHONE, LONG_PHONE_COVERED_EDGES), fullRow],
        [() => runInTerminal(STANDARD_TERMINAL), narrow], [() => runInTerminal(WIDE_TERMINAL), fullRow], [() => runInTerminal(NARROW_TERMINAL), list],
    ];
    for (const [start, expected] of others) {
        const run = await start();
        checkCards(run, expected);
        checkPointerPicks(run);
        checkHover(run);
        run.world.stop();
    }
}

async function main(): Promise<void> {
    await runCards();
    finishSwarmTest("swarm augment cards");
}

void main();
