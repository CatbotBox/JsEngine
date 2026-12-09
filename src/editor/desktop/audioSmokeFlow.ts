import {AUDIO_CLIP_PANE_HOOK, AUDIO_COUNTS_HOOK, AUDIO_PRELOAD_HOOK, AUDIO_PREVIEW_HOOK, hookSelector} from "../project/editorUiHooks";
import type {AudioCounts, AudioPreviewState} from "../project/editorUiHooks";
import type {SmokeFlow, SmokeHost} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {hotReloadByTouchingCode} from "./reloadSmokeSteps";
import {
    ARIA_PRESSED,
    ARIA_SELECTED,
    COMMANDS,
    DISABLED_ATTRIBUTE,
    dockPanel,
    EDITOR_TITLE,
    ENTER_CHORD,
    GAME_VIEWPORT,
    pauseScript,
    PROJECT_BUDGET_MS,
    projectItem,
    runFromMenu,
    setPlaying,
    showDockTab,
    TITLE_ATTRIBUTE,
    toolbarCommand,
    TRUE_TEXT,
} from "./editorSmokeSteps";

const AUDIO_GALLERY_NAME = "Audio gallery";
const SOUNDS_FOLDER = "sounds";
const BEEP_CLIP = "sounds/beep.wav";
const HUM_CLIP = "sounds/hum.wav";
const BEEP_CHORD = "Space";
const HUM_CHORD = "M";
const EDIT_MODE_SILENCE_MS = 500;
const NO_LIVE_VOICES = 0;
const NO_PLAYS = 0;
const PREVIEW_PROBE_PROPERTY = "__smokeAudioPreview";
const PREVIEW_PROBE_SCRIPT = `(window.${PREVIEW_PROBE_PROPERTY} ?? [])`;
const PLAYING_PREVIEW: AudioPreviewState = "playing";
const IDLE_PREVIEW: AudioPreviewState = "idle";
const FAILED_PREVIEW: AudioPreviewState = "failed";
const GAME_CANVAS = `${GAME_VIEWPORT} canvas`;

function clipPane(path: string): string {
    return `${dockPanel("inspector")} ${hookSelector(AUDIO_CLIP_PANE_HOOK, path)}`;
}

function clipPreviewButton(path: string): string {
    return `${clipPane(path)} ${hookSelector(AUDIO_PREVIEW_HOOK)}`;
}

function clipPreloadCheckbox(path: string): string {
    return `${clipPane(path)} ${hookSelector(AUDIO_PRELOAD_HOOK, path)}`;
}

function installPreviewProbeScript(button: string): string {
    return `(() => {
        const button = document.querySelector(${JSON.stringify(button)});
        if (button === null) return false;
        const states = window.${PREVIEW_PROBE_PROPERTY} = [button.getAttribute(${JSON.stringify(AUDIO_PREVIEW_HOOK)})];
        new MutationObserver(() => states.push(button.getAttribute(${JSON.stringify(AUDIO_PREVIEW_HOOK)}))).observe(button, {attributes: true, attributeFilter: [${JSON.stringify(AUDIO_PREVIEW_HOOK)}]});
        return true;
    })()`;
}

function checkedScript(selector: string): string {
    return `(document.querySelector(${JSON.stringify(selector)})?.checked ?? null)`;
}

async function audioCounts(ui: SmokeUi): Promise<AudioCounts> {
    const text = await ui.attribute(GAME_VIEWPORT, AUDIO_COUNTS_HOOK);
    if (text === null) return ui.fail(`the Game view shows no ${AUDIO_COUNTS_HOOK}: the page has seen no audio records from the game`);
    return JSON.parse(text) as AudioCounts;
}

async function waitForAudioCounts(ui: SmokeUi, description: string, wanted: (counts: AudioCounts) => boolean): Promise<AudioCounts> {
    let seen: AudioCounts | undefined;
    await ui.waitFor(description, async () => wanted(seen = await audioCounts(ui))).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen ?? null)}`));
    return seen!;
}

async function pressInGameView(ui: SmokeUi, chord: string): Promise<void> {
    await ui.click(GAME_VIEWPORT, "the Game view");
    await ui.waitForFocus(GAME_CANVAS, "the Game view's canvas");
    await ui.press(chord);
}

async function selectClip(ui: SmokeUi, path: string): Promise<void> {
    await ui.click(projectItem(path), path);
    await ui.waitForAttribute(projectItem(path), ARIA_SELECTED, TRUE_TEXT, path);
    await ui.waitForVisible(clipPane(path), `the clip pane of ${path} in the Inspector`);
}

async function previewToggles(ui: SmokeUi, path: string): Promise<string> {
    const button = clipPreviewButton(path);
    await ui.waitForAttribute(button, AUDIO_PREVIEW_HOOK, IDLE_PREVIEW, `the preview button of ${path}`);
    ui.expect(await ui.read<boolean>(installPreviewProbeScript(button)), `the preview button of ${path} could not be watched`);
    await ui.click(button, `the preview button of ${path}`);
    let states: readonly string[] = [];
    await ui.waitFor(`the preview of ${path} to play`, async () => {
        states = await ui.read<string[]>(PREVIEW_PROBE_SCRIPT);
        return states.includes(PLAYING_PREVIEW) || states.includes(FAILED_PREVIEW);
    }).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the button went ${states.join(" -> ")}`));
    ui.expect(!states.includes(FAILED_PREVIEW), `the preview of ${path} failed: ${await ui.attribute(button, TITLE_ATTRIBUTE) ?? ""}`);
    if (await ui.attribute(button, AUDIO_PREVIEW_HOOK) !== IDLE_PREVIEW) await ui.click(button, `the preview button of ${path} to stop it`);
    await ui.waitForAttribute(button, AUDIO_PREVIEW_HOOK, IDLE_PREVIEW, `the preview button of ${path} after stopping`);
    return (await ui.read<string[]>(PREVIEW_PROBE_SCRIPT)).join(" -> ");
}

async function preloadShown(ui: SmokeUi, path: string): Promise<boolean | null> {
    const checkbox = clipPreloadCheckbox(path);
    if (await ui.attribute(checkbox, DISABLED_ATTRIBUTE) !== null) return null;
    return await ui.read<boolean | null>(checkedScript(checkbox));
}

async function waitForPreload(ui: SmokeUi, path: string, preload: boolean, description: string): Promise<void> {
    let seen: boolean | null = null;
    await ui.waitFor(description, async () => (seen = await preloadShown(ui, path)) === preload)
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the checkbox showed ${String(seen)}`));
}

async function playbackSteps(ui: SmokeUi): Promise<string> {
    await setPlaying(ui, false);
    const editing = await audioCounts(ui);
    await pressInGameView(ui, BEEP_CHORD);
    await ui.read<boolean>(pauseScript(EDIT_MODE_SILENCE_MS));
    ui.expect((await audioCounts(ui)).plays === editing.plays, `${BEEP_CHORD} in the Game view played audio in edit mode`);
    await setPlaying(ui, true);
    await pressInGameView(ui, BEEP_CHORD);
    const beeped = await waitForAudioCounts(ui, `a PLAY after ${BEEP_CHORD} in play mode`, counts => counts.plays > editing.plays);
    await ui.press(HUM_CHORD);
    const humming = await waitForAudioCounts(ui, `a PLAY of the hum after ${HUM_CHORD}`, counts => counts.plays > beeped.plays && counts.liveVoices > NO_LIVE_VOICES);
    const pause = toolbarCommand(COMMANDS.pause);
    await ui.click(pause, "the Pause button");
    await ui.waitForAttribute(pause, ARIA_PRESSED, TRUE_TEXT, "the Pause button");
    const paused = await waitForAudioCounts(ui, "a SUSPEND after Pause", counts => counts.suspends > humming.suspends);
    ui.expect(paused.stopAlls === humming.stopAlls && paused.liveVoices > NO_LIVE_VOICES, `Pause stopped voices: ${JSON.stringify(paused)}`);
    await setPlaying(ui, false);
    const stopped = await waitForAudioCounts(ui, "no live voices after Stop", counts => counts.liveVoices === NO_LIVE_VOICES);
    return `editing ${JSON.stringify(editing)}, playing ${JSON.stringify(humming)}, paused ${JSON.stringify(paused)}, stopped ${JSON.stringify(stopped)}`;
}

async function clipSteps(ui: SmokeUi): Promise<string> {
    await showDockTab(ui, "project");
    if (!await ui.isVisible(projectItem(BEEP_CLIP))) {
        await ui.click(projectItem(SOUNDS_FOLDER), `the ${SOUNDS_FOLDER} folder`);
        await ui.press(ENTER_CHORD);
        await ui.waitForVisible(projectItem(BEEP_CLIP), `${BEEP_CLIP} in the Project panel`);
    }
    await selectClip(ui, BEEP_CLIP);
    const previewed = await previewToggles(ui, BEEP_CLIP);
    await selectClip(ui, HUM_CLIP);
    await ui.waitFor(`the Preload checkbox of ${HUM_CLIP} to show its setting`, async () => await preloadShown(ui, HUM_CLIP) !== null);
    const preloadBefore = await preloadShown(ui, HUM_CLIP) === true;
    try {
        await ui.click(clipPreloadCheckbox(HUM_CLIP), `the Preload checkbox of ${HUM_CLIP}`);
        await waitForPreload(ui, HUM_CLIP, !preloadBefore, `the Preload checkbox of ${HUM_CLIP} to change`);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await waitForPreload(ui, HUM_CLIP, preloadBefore, `undo to restore the Preload setting of ${HUM_CLIP}`);
    } finally {
        if (await preloadShown(ui, HUM_CLIP) === !preloadBefore) await ui.click(clipPreloadCheckbox(HUM_CLIP), `the Preload checkbox of ${HUM_CLIP} to restore it`);
    }
    return `the ${BEEP_CLIP} preview went ${previewed}; Preload of ${HUM_CLIP} toggled from ${String(preloadBefore)} and undone`;
}

async function audioCountsText(ui: SmokeUi): Promise<string | null> {
    return await ui.attribute(GAME_VIEWPORT, AUDIO_COUNTS_HOOK);
}

async function hotReloadWhilePlayingSteps(ui: SmokeUi, host: SmokeHost): Promise<string> {
    await setPlaying(ui, true);
    const before = await audioCountsText(ui);
    await pressInGameView(ui, HUM_CHORD);
    const humming = await waitForAudioCounts(ui, `the looping hum to play after ${HUM_CHORD}`, counts => counts.liveVoices > NO_LIVE_VOICES && JSON.stringify(counts) !== before);
    const reloaded = await hotReloadByTouchingCode(ui, host);
    ui.expect(await ui.attribute(toolbarCommand(COMMANDS.play), ARIA_PRESSED) === TRUE_TEXT, "play mode ended with the hot reload");
    const afterReload = await audioCountsText(ui);
    await pressInGameView(ui, BEEP_CHORD);
    const beeped = await waitForAudioCounts(ui, `a PLAY from the reloaded game after ${BEEP_CHORD}`, counts => counts.plays > NO_PLAYS && JSON.stringify(counts) !== afterReload);
    await setPlaying(ui, false);
    const stopped = await waitForAudioCounts(ui, "no live voices after Stop", counts => counts.liveVoices === NO_LIVE_VOICES);
    return `humming ${JSON.stringify(humming)}; ${reloaded}; the reloaded game played ${JSON.stringify(beeped)}; stopped ${JSON.stringify(stopped)}`;
}

export const audioHotReloadFlow: SmokeFlow = {
    name: "audioHotReload",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        if (!((await ui.text(EDITOR_TITLE)) ?? "").includes(AUDIO_GALLERY_NAME)) {
            note(`only the ${AUDIO_GALLERY_NAME} project is checked for audio across a hot reload`);
            return;
        }
        try {
            note(await hotReloadWhilePlayingSteps(ui, host));
        } finally {
            await setPlaying(ui, false).catch(() => undefined);
        }
    },
};

export const audioFlow: SmokeFlow = {
    name: "audio",
    async run({ui, note}) {
        if (!((await ui.text(EDITOR_TITLE)) ?? "").includes(AUDIO_GALLERY_NAME)) {
            note(`only the ${AUDIO_GALLERY_NAME} project is checked for audio`);
            return;
        }
        note(await playbackSteps(ui));
        note(await clipSteps(ui));
    },
};
