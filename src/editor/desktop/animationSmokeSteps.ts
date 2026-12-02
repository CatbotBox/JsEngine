import {join} from "path";
import {
    ANIMATION_CLIP_CHOICE_HOOK,
    ANIMATION_CLIP_HOOK,
    ANIMATION_PLAYBACK_HOOK,
    ANIMATION_PREVIEW_HOOK,
    DOCK_PANEL_HOOK,
    hookSelector,
    MODAL_HOOK,
    SCENE_TAB_CLOSE_HOOK,
    SCENE_TAB_HOOK,
} from "../project/editorUiHooks";
import type {EditorMenuId} from "../project/editorUiHooks";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../engine/animation/spriteAnimationFile";
import {TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "../../engine/animation/textAnimationFile";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../../engine/rendering/2d/spritePatternFile";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import type {SmokeHost} from "./smokeFlows";
import {SmokeFailure} from "./smokeUi";
import type {SmokeUi} from "./smokeUi";
import {
    ACTIVE_SCENE_TAB,
    ARIA_SELECTED,
    closeMenus,
    COMMANDS,
    ENTITY_ROWS,
    FALSE_TEXT,
    menuCommandEnabled,
    PAGE_CLOCK_SCRIPT,
    popupCommand,
    projectItem,
    runFromMenu,
    SCENE_TABS,
    sceneTab,
    SELECTED_ENTITY_ROWS,
    showDockTab,
    TRUE_TEXT,
} from "./editorSmokeSteps";

export const ANIMATION_SHEET_FILE = "SmokeSheet.pattern.json";
export const SPRITE_ANIMATION_FILE = "SmokeSprite.spriteanim.json";
export const TEXT_ANIMATION_FILE = "SmokeText.textanim.json";
export const ANIMATED_SCENE_FILE = "SmokeAnimated.scene.json";
const ANIMATED_ENTITY_NAME = "SmokeAnimated";
const ANIMATED_ENTITY_ID = 1;
const ANIMATION_FRAME_SIZE_PX = 2;
const LOOPING_CLIP = "walk";
const ONCE_CLIP = "hit";
const ADDED_CLIP = "jump";
const FIRST_TEXT_CLIP = "idle";
const SECOND_TEXT_CLIP = "wave";
const FIRST_CLIP_VALUE = "";
const LOOPING_FRAME_MS = 100;
const LONG_ONCE_FRAME_MS = 600_000;
const TEXT_FRAME_MS = 200;
const TEXT_ROW_SEPARATOR = "\n";
const RELOADING_GAME_CODE_TEXT = "Reloading the game code";
const RELOADED_GAME_CODE_TEXT = "Reloaded the game code";
const GAME_RELOAD_TIMEOUT_MS = 120_000;
const RELOAD_QUIET_MS = 3_000;
const NOT_FOUND = -1;
export const ANIMATION_SHEET_TEXT = JSON.stringify({
    format: SPRITE_PATTERN_FILE_FORMAT,
    version: SPRITE_PATTERN_FILE_VERSION,
    rows: ["rrgg", "rrgg"],
    palette: [{char: "r", rgb: "#ff0000"}, {char: "g", rgb: "#00ff00"}],
});
export const SPRITE_ANIMATION_CLIPS: readonly object[] = [
    {name: LOOPING_CLIP, frames: [0, 1], frameMs: LOOPING_FRAME_MS, loop: "Loop"},
    {name: ONCE_CLIP, frames: [1, 0], frameDurationsMs: [LONG_ONCE_FRAME_MS, LONG_ONCE_FRAME_MS], loop: "Once", flipX: true},
];
const ADDED_SPRITE_ANIMATION_CLIP = {name: ADDED_CLIP, frames: [0], frameMs: LOOPING_FRAME_MS, loop: "Once"};
const TEXT_ANIMATION_FRAMES: readonly (readonly string[])[] = [["(o)", "/|)"], ["(o/", " | "]];
export const TEXT_ANIMATION_TEXT = JSON.stringify({
    format: TEXT_ANIMATION_FILE_FORMAT,
    version: TEXT_ANIMATION_FILE_VERSION,
    frames: TEXT_ANIMATION_FRAMES,
    clips: [
        {name: FIRST_TEXT_CLIP, frames: [0], frameMs: TEXT_FRAME_MS, loop: "Loop"},
        {name: SECOND_TEXT_CLIP, frames: [0, 1], frameMs: TEXT_FRAME_MS, loop: "PingPong"},
    ],
});
export const ANIMATED_SCENE_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [{
        id: ANIMATED_ENTITY_ID,
        name: ANIMATED_ENTITY_NAME,
        enabled: true,
        components: {
            LocalPosition: {xyz: [0, 0, 0]},
            Sprite: {image: null, tint: "#ffffff", opacity: 1},
            SpriteAnimator: {animation: {path: SPRITE_ANIMATION_FILE}, clip: FIRST_CLIP_VALUE, speed: 1, playing: true, timeMs: 0},
        },
    }],
});
export const ASEPRITE_JSON_FILE = "SmokeAseprite.json";
export const ASEPRITE_SHEET_FILE = "SmokeAsepriteSheet.pattern.json";
export const ASEPRITE_ANIMATION_FILE = "SmokeAseprite.spriteanim.json";
export const ASEPRITE_CLIP = "blink";
const ASEPRITE_FRAME_COUNT = 2;
const ASEPRITE_FRAME_MS = 150;
export const ASEPRITE_JSON_TEXT = JSON.stringify({
    frames: Array.from({length: ASEPRITE_FRAME_COUNT}, (_, index) => ({
        frame: {x: index * ANIMATION_FRAME_SIZE_PX, y: 0, w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        rotated: false,
        trimmed: false,
        spriteSourceSize: {x: 0, y: 0, w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        sourceSize: {w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        duration: ASEPRITE_FRAME_MS,
    })),
    meta: {
        app: "https://www.aseprite.org/",
        image: ASEPRITE_SHEET_FILE,
        size: {w: ASEPRITE_FRAME_COUNT * ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        frameTags: [{name: ASEPRITE_CLIP, from: 0, to: ASEPRITE_FRAME_COUNT - 1, direction: "pingpong"}],
    },
});
const INSPECTOR_PANEL = hookSelector(DOCK_PANEL_HOOK, "inspector");
export const INSPECTOR_SPRITE_STAGE = `${INSPECTOR_PANEL} canvas${hookSelector(ANIMATION_PREVIEW_HOOK, "sprite")}`;
const INSPECTOR_TEXT_STAGE = `${INSPECTOR_PANEL} pre${hookSelector(ANIMATION_PREVIEW_HOOK, "text")}`;
const INSPECTOR_PLAYBACK = `${INSPECTOR_PANEL} ${hookSelector(ANIMATION_PLAYBACK_HOOK)}`;
const SPRITE_ANIMATOR_CLIP_CHOICE = `${INSPECTOR_PANEL} select${hookSelector(ANIMATION_CLIP_CHOICE_HOOK, "SpriteAnimator")}`;
const PLAYING_STATE = "playing";
const PAUSED_STATE = "paused";
const DISCARD_CHANGES_TITLE = "Don't save";
const DISCARD_CHANGES_BUTTON = `${hookSelector(MODAL_HOOK, "choice")} button[title=${JSON.stringify(DISCARD_CHANGES_TITLE)}]`;
const SPRITE_STAGE_SIZE_SCRIPT = `(() => {
    const canvas = document.querySelector(${JSON.stringify(INSPECTOR_SPRITE_STAGE)});
    return canvas === null ? null : {width: canvas.width, height: canvas.height};
})()`;
const CLIP_CHOICE_VALUES_SCRIPT = `[...(document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)})?.options ?? [])].map(option => option.value)`;
const CLIP_CHOICE_VALUE_SCRIPT = `document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)})?.value ?? null`;

async function waitForMenuCommandEnabled(ui: SmokeUi, menu: EditorMenuId, command: string, description: string): Promise<void> {
    await ui.waitFor(`${description} to be enabled`, async () => {
        const enabled = await menuCommandEnabled(ui, menu, command);
        await closeMenus(ui);
        return enabled;
    });
}

export function spriteAnimationText(clips: readonly object[]): string {
    return JSON.stringify({
        format: SPRITE_ANIMATION_FILE_FORMAT,
        version: SPRITE_ANIMATION_FILE_VERSION,
        source: {sheet: ANIMATION_SHEET_FILE, frameWidth: ANIMATION_FRAME_SIZE_PX, frameHeight: ANIMATION_FRAME_SIZE_PX},
        clips,
    });
}

function lastIndexMatching(texts: readonly string[], text: string): number {
    return texts.findLastIndex(entry => entry.includes(text));
}

export async function waitForSettledReload(ui: SmokeUi, consoleEntries: string): Promise<void> {
    let lastStart = NOT_FOUND;
    let quietSinceMs = 0;
    await ui.waitFor("the game code to reload with the animation systems the new scene brings, and no further reload to start", async () => {
        const texts = await ui.texts(consoleEntries);
        const start = lastIndexMatching(texts, RELOADING_GAME_CODE_TEXT);
        const nowMs = await ui.read<number>(PAGE_CLOCK_SCRIPT);
        if (start === NOT_FOUND || lastIndexMatching(texts, RELOADED_GAME_CODE_TEXT) < start) return false;
        if (start !== lastStart) {
            lastStart = start;
            quietSinceMs = nowMs;
            return false;
        }
        return nowMs - quietSinceMs >= RELOAD_QUIET_MS;
    }, GAME_RELOAD_TIMEOUT_MS);
}

export function inspectorClipRow(name: string): string {
    return `${INSPECTOR_PANEL} ${hookSelector(ANIMATION_CLIP_HOOK, name)}`;
}

function chooseClipScript(name: string): string {
    return `(() => {
        const select = document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)});
        if (select === null) return false;
        select.value = ${JSON.stringify(name)};
        select.dispatchEvent(new Event("change", {bubbles: true}));
        return true;
    })()`;
}

function sameValues(seen: readonly string[], expected: readonly string[]): boolean {
    return seen.length === expected.length && seen.every((value, index) => value === expected[index]);
}

async function waitForClipChoices(ui: SmokeUi, expected: readonly string[], description: string): Promise<void> {
    let seen: string[] = [];
    await ui.waitFor(`${description} to list ${JSON.stringify(expected)}`, async () => sameValues(seen = await ui.read<string[]>(CLIP_CHOICE_VALUES_SCRIPT), expected)).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen)}`);
    });
}

async function waitForClipChoice(ui: SmokeUi, expected: string, description: string): Promise<void> {
    let seen: string | null = null;
    await ui.waitFor(`${description} to show ${JSON.stringify(expected)}`, async () => (seen = await ui.read<string | null>(CLIP_CHOICE_VALUE_SCRIPT)) === expected).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen)}`);
    });
}

async function togglePlayback(ui: SmokeUi): Promise<void> {
    const before = await ui.attribute(INSPECTOR_PLAYBACK, ANIMATION_PLAYBACK_HOOK);
    ui.expect(before === PLAYING_STATE || before === PAUSED_STATE, `the playback button says ${String(before)}`);
    const after = before === PLAYING_STATE ? PAUSED_STATE : PLAYING_STATE;
    await ui.click(INSPECTOR_PLAYBACK, "the animation preview's playback button");
    await ui.waitForAttribute(INSPECTOR_PLAYBACK, ANIMATION_PLAYBACK_HOOK, after, "the animation preview's playback button");
}

export async function previewAnimationFiles(ui: SmokeUi): Promise<void> {
    await showDockTab(ui, "project");
    await ui.click(projectItem(SPRITE_ANIMATION_FILE), SPRITE_ANIMATION_FILE);
    await ui.waitForVisible(INSPECTOR_SPRITE_STAGE, "the sprite animation preview in the inspector");
    await ui.waitForVisible(inspectorClipRow(LOOPING_CLIP), `the ${LOOPING_CLIP} clip row`);
    await ui.waitForVisible(inspectorClipRow(ONCE_CLIP), `the ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(LOOPING_CLIP), ARIA_SELECTED, TRUE_TEXT, `the first clip row, ${LOOPING_CLIP},`);
    const size = await ui.read<{width: number, height: number} | null>(SPRITE_STAGE_SIZE_SCRIPT);
    ui.expect(size !== null && size.width === ANIMATION_FRAME_SIZE_PX && size.height === ANIMATION_FRAME_SIZE_PX, `the sprite preview canvas is ${JSON.stringify(size)}, not one ${ANIMATION_FRAME_SIZE_PX}x${ANIMATION_FRAME_SIZE_PX} frame`);
    await ui.click(inspectorClipRow(ONCE_CLIP), `the ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(ONCE_CLIP), ARIA_SELECTED, TRUE_TEXT, `the clicked ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(LOOPING_CLIP), ARIA_SELECTED, FALSE_TEXT, `the ${LOOPING_CLIP} clip row after choosing ${ONCE_CLIP}`);
    await togglePlayback(ui);
    await togglePlayback(ui);
    await ui.click(projectItem(TEXT_ANIMATION_FILE), TEXT_ANIMATION_FILE);
    await ui.waitForVisible(INSPECTOR_TEXT_STAGE, "the text animation preview in the inspector");
    await ui.waitForVisible(inspectorClipRow(FIRST_TEXT_CLIP), `the ${FIRST_TEXT_CLIP} clip row`);
    await ui.waitForVisible(inspectorClipRow(SECOND_TEXT_CLIP), `the ${SECOND_TEXT_CLIP} clip row`);
    const firstFrame = TEXT_ANIMATION_FRAMES[0].join(TEXT_ROW_SEPARATOR).trim();
    await ui.waitFor(`the text preview to show the first frame ${JSON.stringify(firstFrame)}`, async () => await ui.text(INSPECTOR_TEXT_STAGE) === firstFrame);
}

async function closeSceneTabDiscarding(ui: SmokeUi, key: string, tabsAfter: number): Promise<void> {
    await ui.click(`${sceneTab(key)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, `the ${key} tab's close button`);
    await ui.waitFor(`the ${key} tab to close or ask to save`, async () => await ui.visibleCount(SCENE_TABS) === tabsAfter || await ui.isVisible(DISCARD_CHANGES_BUTTON));
    if (await ui.isVisible(DISCARD_CHANGES_BUTTON)) await ui.click(DISCARD_CHANGES_BUTTON, DISCARD_CHANGES_TITLE);
    await ui.waitForCount(SCENE_TABS, tabsAfter, "scene tabs after closing the animated scene");
}

export async function chooseAnimatorClip(ui: SmokeUi, host: SmokeHost, folder: string): Promise<void> {
    const tabsBefore = await ui.visibleCount(SCENE_TABS);
    const firstKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
    await showDockTab(ui, "project");
    await ui.rightClick(projectItem(ANIMATED_SCENE_FILE), ANIMATED_SCENE_FILE);
    await ui.click(popupCommand(COMMANDS.openAsset), "Open in the scene's context menu");
    await ui.waitForCount(SCENE_TABS, tabsBefore + 1, "scene tabs after opening the animated scene");
    await ui.waitFor("the animated scene's tab to be active", async () => await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK) !== firstKey);
    const sceneKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
    if (sceneKey === null) ui.fail("no scene tab is active after opening the animated scene");
    await ui.waitForCount(ENTITY_ROWS, 1, "entity rows of the animated scene");
    await ui.click(ENTITY_ROWS, ANIMATED_ENTITY_NAME);
    await ui.waitFor(`${ANIMATED_ENTITY_NAME} to be selected`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(ANIMATED_ENTITY_NAME));
    await ui.waitForVisible(SPRITE_ANIMATOR_CLIP_CHOICE, "the SpriteAnimator clip dropdown");
    await waitForClipChoices(ui, [FIRST_CLIP_VALUE, LOOPING_CLIP, ONCE_CLIP], "the SpriteAnimator clip dropdown");
    await waitForClipChoice(ui, FIRST_CLIP_VALUE, "the SpriteAnimator clip dropdown");
    ui.expect(await ui.read<boolean>(chooseClipScript(ONCE_CLIP)), "the SpriteAnimator clip dropdown went away before a clip was chosen");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after choosing a clip");
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.undo, "Undo after choosing a clip");
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.redo, "Redo after undoing the clip choice");
    await waitForClipChoice(ui, FIRST_CLIP_VALUE, "the SpriteAnimator clip dropdown after Undo");
    await runFromMenu(ui, "edit", COMMANDS.redo);
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.undo, "Undo after redoing the clip choice");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after Redo");
    await host.writeFile(join(folder, SPRITE_ANIMATION_FILE), spriteAnimationText([...SPRITE_ANIMATION_CLIPS, ADDED_SPRITE_ANIMATION_CLIP]));
    await waitForClipChoices(ui, [FIRST_CLIP_VALUE, LOOPING_CLIP, ONCE_CLIP, ADDED_CLIP], "the SpriteAnimator clip dropdown after the file gained a clip");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after the file gained a clip");
    await closeSceneTabDiscarding(ui, sceneKey, tabsBefore);
}
