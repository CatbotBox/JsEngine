import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {isNameMenuOpen, NameMenuAction, NameMenuButton, NameMenuField, openNameMenu} from "../../../src/engine/leaderboards/menu";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {NOT_IN_TREE, UiFocus, UiRect, UiText, UiTextField, UiTreeIndex} from "../../../src/engine/ui";
import {holdTouchStick, PHONE_SCREENS, releaseTouchStick} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {cutTexts, overflowText, panelShown, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import {wrongButtonsUnderFinger} from "../../support/uiPointer";
import type {ScreenUnits} from "../../support/uiPanels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, PIXEL_SCREEN, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const PANEL = "nameMenuPanel";
const PHONE_PX = {width: 844, height: 390};
const PHONE: ScreenUnits = {columns: PHONE_PX.width / PIXEL_SCREEN.cellWidthPx, rows: PHONE_PX.height / PIXEL_SCREEN.cellHeightPx};
const SMALLEST_SCREEN: ScreenUnits = {columns: 80, rows: 28};
const LONGEST_NAME = "WWWWWWWWWWWW";
const SMALLEST_TAP_PX = 30;
const LETTER_KEYS = 40;
const LAYOUT_FRAMES = 5;
const CORNER_UNITS = 0.5;
const HALF = 0.5;
const WITH_ENTITIES = {includeEntity: true} as const;
const LETTERS_LINE = /A +B +C +D +E +F +G +H +I +J/;
const WORDS_LINE = /Z +- +\. +Space +Del\b/;

interface ShownButton {
    readonly action: NameMenuAction;
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly widthPx: number;
    readonly heightPx: number;
}

function shownButtons(world: DebugWorld): ShownButton[] {
    const tree = world.resources.get(UiTreeIndex), shown: ShownButton[] = [];
    new EntityQuery(world, [NameMenuButton, UiRect, UiText]).stream({read: {button: NameMenuButton, rect: UiRect, label: UiText}}, WITH_ENTITIES).consume(({entity, button, rect, label}) => {
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE) return;
        const scale = tree.scaleOf(node);
        shown.push({
            action: button.action, text: label.text.trim(), x: (rect.x + rect.width * HALF) * scale, y: (rect.y + rect.height * HALF) * scale,
            widthPx: rect.width * scale * PIXEL_SCREEN.cellWidthPx, heightPx: rect.height * scale * PIXEL_SCREEN.cellHeightPx,
        });
    });
    return shown;
}

function typedName(world: DebugWorld): string | undefined {
    let name: string | undefined;
    new EntityQuery(world, [NameMenuField, UiTextField]).stream({read: {field: UiTextField}}).consume(({field}) => {
        name = field.text;
    });
    return name;
}

function openMenu({driver, world}: MarbleSession): void {
    openNameMenu(world, driver.config.nameMenuPrefab!);
    driver.step(LAYOUT_FRAMES);
}

function closeMenu({driver}: MarbleSession): void {
    driver.press(Key.Escape);
    driver.settleMenu();
}

function expectFits({world}: MarbleSession, screen: ScreenUnits, device: string): void {
    const outside = partsOutside(world, PANEL, screen);
    expect(panelShown(world, PANEL) && outside.length === 0, `with ${device} every part stays inside the panel and ${screen.columns}x${screen.rows} (${overflowText(outside)})`);
}

function expectWholeTexts({world}: MarbleSession, device: string): void {
    const cut = cutTexts(world, PANEL);
    expect(cut.length === 0, `with ${device} every text is whole (${cut.join("; ")})`);
}

async function checkMenu(session: MarbleSession, screen: ScreenUnits): Promise<void> {
    const {driver, world} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    driver.press(Key.Tab);
    openMenu(session);
    expectFits(session, screen, "a keyboard");
    expect(shownButtons(world).length === screenChoices(world) && !panelShown(world, "titlePanel"), "a keyboard gets the field and the two buttons, over the hidden title");
    closeMenu(session);
    expect(!isNameMenuOpen(world) && panelShown(world, "titlePanel"), "Esc brings the title back");
    driver.touchAt(CORNER_UNITS, CORNER_UNITS);
    openMenu(session);
    expectFits(session, screen, "touch");
    expectWholeTexts(session, "touch");
    expect(shownButtons(world).length === screenChoices(world) + LETTER_KEYS, `touch gets all ${LETTER_KEYS} letter keys`);
    for (const wanted of ["M", "I", "A"]) {
        const {x, y} = shownButtons(world).find(({text}) => text === wanted)!;
        driver.touchAt(x, y);
        driver.settleMenu();
    }
    expect(typedName(world) === "Mia" && world.resources.get(UiFocus).focusVisible, `tapping M, I and A types Mia (${typedName(world)})`);
}

function screenChoices(world: DebugWorld): number {
    return shownButtons(world).filter(({action}) => action === NameMenuAction.Save || action === NameMenuAction.Cancel).length;
}

async function checkWindow(screen: ScreenUnits): Promise<MarbleSession> {
    log(`--- the name dialog in a window of ${screen.columns}x${screen.rows}`);
    const session = await startPixelsMarble(new MemorySaveDataStore(), screen);
    await checkMenu(session, screen);
    return session;
}

async function checkPhone(): Promise<void> {
    const session = await checkWindow(PHONE), buttons = shownButtons(session.world);
    const smallest = {width: Math.min(...buttons.map(({widthPx}) => widthPx)), height: Math.min(...buttons.map(({heightPx}) => heightPx))};
    expect(smallest.width >= SMALLEST_TAP_PX && smallest.height >= SMALLEST_TAP_PX, `on a phone every button is at least ${SMALLEST_TAP_PX} px (${smallest.width.toFixed(1)}x${smallest.height.toFixed(1)})`);
    session.world.stop();
}

async function checkCoveredPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the name dialog beside the covered edges of ${phone.label}`);
    const screen = {columns: phone.widthPx / PIXEL_SCREEN.cellWidthPx, rows: phone.heightPx / PIXEL_SCREEN.cellHeightPx};
    const session = await startPixelsMarble(new MemorySaveDataStore(), screen, undefined, phone.covered), {driver, world} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    if (phone.hasTouchControls) driver.connectTouchControls();
    driver.touchAt(CORNER_UNITS, CORNER_UNITS);
    openMenu(session);
    driver.type(LONGEST_NAME);
    driver.settleMenu();
    const problems = problemsBesideCoveredEdges(world, PANEL, screen);
    expect(typedName(world) === LONGEST_NAME && shownButtons(world).length === screenChoices(world) + LETTER_KEYS && problems.length === 0, `it stays clear of them with a name and all letters (${problems})`);
    expectWholeTexts(session, phone.label);
    if (phone.hasTouchControls) holdTouchStick(world);
    const wrong = await wrongButtonsUnderFinger(world, PANEL, () => driver.step());
    expect(wrong.length === 0, `a finger presses the key it is on (${wrong.join("; ")})`);
    if (phone.hasTouchControls) releaseTouchStick(world);
    world.stop();
}

async function checkTerminal(): Promise<void> {
    log("--- the name dialog in a terminal");
    const session = await startCellsMarble(new MemorySaveDataStore());
    await checkMenu(session, CELLS_SIZE);
    const screen = session.screen();
    expect(LETTERS_LINE.test(screen) && WORDS_LINE.test(screen) && screen.includes("Tap the letters"), `the letters, Space, Del and the hint can be read\n${screen}`);
    session.world.stop();
}

async function main(): Promise<void> {
    (await checkWindow(SMALLEST_SCREEN)).world.stop();
    await checkPhone();
    for (const phone of PHONE_SCREENS) await checkCoveredPhone(phone);
    await checkTerminal();
    finishMarbleTest("marble name dialog");
}

void main();
