import {expect, log} from "../integrationReport";
import {sleep} from "../waiting";
import {GAME_VIEW} from "./editorPage";
import type {KeptProjectsPlace} from "./keptProjects";
import type {PressedKey} from "./testBrowser";

const FIRST_GAME = "first-game", SCORE_SCRIPT = "scripts/scoreText.ts", COIN_SCRIPT = "scripts/coins.ts", LONG_SCRIPT = "scripts/long.ts";
const SCRIPTS_FOLDER = {x: 66, y: 681}, FIRST_FILE = {x: 220, y: 635}, FILE_SPACING_X = 77;
const COIN_FILE = 0, LONG_FILE = 1, SCORE_FILE = 4;
const SCENE_TAB = {x: 249, y: 69}, PROJECT_TAB = {x: 30, y: 565}, CONSOLE_TAB = {x: 102, y: 565}, LAST_CONSOLE_LINE = {x: 430, y: 753};
const CODE_FIRST_LINE = {x: 520, y: 117}, CODE_VIEW = {x: 222, y: 84, width: 420, height: 456}, STATUS_BAR = {x: 0, y: 0, width: 1400, height: 24}, ADD_ENTITY_BUTTON = {x: 188, y: 87, width: 20, height: 18}, TOOLBAR = {x: 0, y: 26, width: 530, height: 30};
const S: PressedKey = {key: "s", code: "KeyS", keyCode: 83}, F: PressedKey = {key: "f", code: "KeyF", keyCode: 70}, END: PressedKey = {key: "End", code: "End", keyCode: 35};
const TAB: PressedKey = {key: "Tab", code: "Tab", keyCode: 9}, Z: PressedKey = {key: "z", code: "KeyZ", keyCode: 90}, INDENT = "    ";
const HOME: PressedKey = {key: "Home", code: "Home", keyCode: 36}, ENTER: PressedKey = {key: "Enter", code: "Enter", keyCode: 13}, ESCAPE: PressedKey = {key: "Escape", code: "Escape", keyCode: 27}, BACKSPACE: PressedKey = {key: "Backspace", code: "Backspace", keyCode: 8};
const PANEL_MS = 700, BUILD_MS = 2_000, RELOAD_DEADLINE_MS = 15_000;
const LONG_LINES = 2_000, TYPICAL_LETTER_MS = 50, HALF = 0.5, MOST = 0.95;
const LONG_LINE = "export function add(value: number): string { return `${value} of ${Math.max(value, 3)}`; } // adds";
const MISTAKE = "const = ;";
const TYPED = "const typed = \"letters typed one after the other\"; // still fast";
const NOTE_KEYS_AND_DRAWINGS = `{
    const draw = CanvasRenderingContext2D.prototype.putImageData;
    window.keyTimes = [];
    window.drawTimes = [];
    addEventListener("keydown", () => keyTimes.push(performance.now()), true);
    CanvasRenderingContext2D.prototype.putImageData = function (...given) {
        draw.apply(this, given);
        drawTimes.push(performance.now());
    };
}`;

async function openScript({browser}: KeptProjectsPlace, position: number): Promise<void> {
    await browser.click(PROJECT_TAB.x, PROJECT_TAB.y);
    await browser.click(SCRIPTS_FOLDER.x, SCRIPTS_FOLDER.y);
    await sleep(PANEL_MS);
    await browser.doubleClick(FIRST_FILE.x + position * FILE_SPACING_X, FIRST_FILE.y);
    await sleep(PANEL_MS);
}

async function checkTypingAndSaving(place: KeptProjectsPlace): Promise<void> {
    const {browser, editor, picture} = place, before = await editor.fileText(COIN_SCRIPT);
    await openScript(place, COIN_FILE);
    await browser.click(CODE_FIRST_LINE.x, CODE_FIRST_LINE.y);
    await browser.press(HOME);
    await browser.type("// first");
    await browser.press(ENTER);
    expect(await editor.fileText(COIN_SCRIPT) === before, "code panel: typing changes nothing until it is saved");
    await browser.withControl(S);
    expect(await editor.until(async () => await editor.fileText(COIN_SCRIPT) === `// first\n${before}`), "code panel: Ctrl+S writes the file");
    await browser.click(CODE_FIRST_LINE.x, CODE_FIRST_LINE.y);
    await browser.press(HOME);
    await browser.press(TAB);
    await browser.withControl(S);
    expect(await editor.until(async () => await editor.fileText(COIN_SCRIPT) === `${INDENT}// first\n${before}`), "code panel: Tab indents the text instead of leaving the panel");
    await browser.withControl(Z);
    await browser.withControl(S);
    expect(await editor.until(async () => await editor.fileText(COIN_SCRIPT) === `// first\n${before}`), "code panel: Ctrl+Z takes the indent back");
    await openScript(place, SCORE_FILE - 1);
    await browser.withControl(F);
    await sleep(PANEL_MS);
    await browser.type("Score: ");
    await sleep(PANEL_MS);
    await picture(browser, "code-finding");
    await browser.press(ESCAPE);
    await sleep(PANEL_MS);
    const shown = await editor.stillPicture(GAME_VIEW), startedMs = performance.now();
    await browser.type("Coins: ");
    await browser.withControl(S);
    const savedMs = performance.now();
    expect(await editor.until(async () => (await editor.fileText(SCORE_SCRIPT)).includes("`Coins: ")), "code panel: the found text is replaced by typing");
    await editor.play();
    await editor.changesFrom(GAME_VIEW, shown, RELOAD_DEADLINE_MS);
    await picture(browser, "code-while-playing");
    await editor.stop();
    log(`code panel: typed and saved in ${Math.round(savedMs - startedMs)} ms`);
}

async function checkMistakes(place: KeptProjectsPlace): Promise<void> {
    const {browser, editor, sites, picture} = place, toolbar = await browser.picture(TOOLBAR), working = await editor.fileText(COIN_SCRIPT);
    await openScript(place, COIN_FILE);
    await browser.click(CODE_FIRST_LINE.x, CODE_FIRST_LINE.y);
    await browser.press(END);
    await browser.press(ENTER);
    await browser.type(MISTAKE);
    const unmarked = await browser.picture(CODE_VIEW), quiet = await browser.picture(STATUS_BAR);
    await browser.withControl(S);
    expect(await editor.changesFrom(STATUS_BAR, quiet) && await browser.picture(TOOLBAR) === toolbar, "code panel: a build error is told without moving the editor down");
    await sleep(BUILD_MS);
    expect(await browser.picture(CODE_VIEW) !== unmarked, "code panel: the mistake is marked in the text");
    await picture(browser, "code-mistake");
    await browser.click(SCENE_TAB.x, SCENE_TAB.y);
    await browser.click(CONSOLE_TAB.x, CONSOLE_TAB.y);
    await sleep(PANEL_MS);
    const withoutCode = await browser.picture(CODE_VIEW);
    await browser.doubleClick(LAST_CONSOLE_LINE.x, LAST_CONSOLE_LINE.y);
    expect(await editor.changesFrom(CODE_VIEW, withoutCode), "code panel: a double click on an error in the Console opens its file");
    await browser.open("about:blank");
    await sleep(PANEL_MS);
    await browser.open(`${sites.site}/app/?backend=pixels&project=${FIRST_GAME}`);
    await editor.until(() => browser.hasProjectServer());
    const notOpened = await browser.picture(GAME_VIEW);
    await editor.changesFrom(GAME_VIEW, notOpened);
    await editor.stillPicture(CODE_VIEW);
    await picture(browser, "code-does-not-build");
    const readOnly = await browser.picture(ADD_ENTITY_BUTTON);
    await browser.press(END);
    for (const _ of MISTAKE) await browser.press(BACKSPACE);
    await browser.withControl(S);
    expect(await editor.until(async () => (await editor.fileText(COIN_SCRIPT)).length - working.length === 1), "code panel: a project whose code does not build opens at the mistake, which can be corrected there");
    expect(await editor.changesFrom(ADD_ENTITY_BUTTON, readOnly), "code panel: the corrected project can be changed again");
    const empty = await editor.stillPicture(GAME_VIEW);
    await editor.play();
    await browser.click(GAME_VIEW.x + GAME_VIEW.width * HALF, GAME_VIEW.y + GAME_VIEW.height * HALF);
    await browser.press({key: "ArrowRight", code: "ArrowRight", keyCode: 39}, PANEL_MS);
    expect(await editor.changesFrom(GAME_VIEW, empty), "code panel: the corrected project opens again with its code and plays");
    await editor.stop();
}

interface DrawnLetters {
    readonly count: number;
    readonly medianMs: number;
    readonly slowMs: number;
}

async function lettersTypedAtTheEnd({browser}: KeptProjectsPlace): Promise<DrawnLetters> {
    await browser.withControl(END);
    await browser.press(ENTER);
    await browser.evaluate("keyTimes.length = drawTimes.length = 0");
    await browser.type(TYPED);
    const keyTimes = await browser.evaluate<number[]>("keyTimes"), drawTimes = await browser.evaluate<number[]>("drawTimes");
    const times = keyTimes.map(pressed => (drawTimes.find(drawn => drawn > pressed) ?? Number.NaN) - pressed).filter(Number.isFinite).sort((a, b) => a - b);
    return {count: times.length, medianMs: times[Math.floor(times.length * HALF)], slowMs: times[Math.floor(times.length * MOST)]};
}

async function checkLongFile(place: KeptProjectsPlace): Promise<void> {
    const {browser, editor, picture} = place, text = Array.from({length: LONG_LINES}, (_, line) => LONG_LINE.replace("add", `add${line}`)).join("\n");
    await browser.evaluate(NOTE_KEYS_AND_DRAWINGS);
    await editor.ask("PUT", `file/${LONG_SCRIPT}`, LONG_LINE);
    await sleep(BUILD_MS);
    await openScript(place, LONG_FILE);
    const inShortFile = await lettersTypedAtTheEnd(place);
    await browser.withControl(S);
    await editor.until(async () => (await editor.fileText(LONG_SCRIPT)).endsWith(TYPED));
    const shortShown = await browser.picture(CODE_VIEW);
    await editor.ask("PUT", `file/${LONG_SCRIPT}`, text);
    await editor.changesFrom(CODE_VIEW, shortShown);
    await sleep(BUILD_MS);
    const {count, medianMs, slowMs} = await lettersTypedAtTheEnd(place);
    await picture(browser, "code-long-file");
    log(`code panel: a letter typed into one line is drawn after ${inShortFile.medianMs?.toFixed(1)} ms, 95 of 100 within ${inShortFile.slowMs?.toFixed(1)} ms`);
    expect(count > TYPED.length * HALF && medianMs < TYPICAL_LETTER_MS, `code panel: a letter typed into ${LONG_LINES} lines is drawn after ${medianMs?.toFixed(1)} ms, 95 of 100 within ${slowMs?.toFixed(1)} ms (${count} measured)`);
    const startedMs = performance.now();
    await browser.withControl(S);
    expect(await editor.until(async () => (await editor.fileText(LONG_SCRIPT)).endsWith(TYPED)), `code panel: ${LONG_LINES} lines are saved, ${Math.round(performance.now() - startedMs)} ms after Ctrl+S`);
    const shown = await browser.picture(CODE_VIEW);
    await editor.ask("PUT", `file/${LONG_SCRIPT}`, "export const replaced = true;");
    expect(await editor.changesFrom(CODE_VIEW, shown), "code panel: an unchanged file follows a change made elsewhere");
    await browser.type("// mine");
    await editor.ask("PUT", `file/${LONG_SCRIPT}`, "export const theirs = true;");
    await sleep(PANEL_MS);
    await browser.withControl(S);
    await sleep(PANEL_MS);
    await picture(browser, "code-changed-by-both");
    expect(await editor.fileText(LONG_SCRIPT) === "export const theirs = true;", "code panel: a file changed on both sides is not overwritten without asking");
    await browser.press(ENTER);
    expect(await editor.until(async () => (await editor.fileText(LONG_SCRIPT)).includes("// mine")), "code panel: Overwrite then saves the version in the panel");
}

export async function checkCodePanel(place: KeptProjectsPlace): Promise<void> {
    await place.editor.forgetProject(FIRST_GAME);
    await place.editor.open(FIRST_GAME, "pixels");
    await checkTypingAndSaving(place);
    await checkMistakes(place);
    await checkLongFile(place);
    await place.browser.click(SCENE_TAB.x, SCENE_TAB.y);
    await place.browser.click(PROJECT_TAB.x, PROJECT_TAB.y);
    await sleep(PANEL_MS);
    await place.editor.forgetProject(FIRST_GAME);
}
