import {MARBLE_PROJECT} from "../demoProjects";
import {controlHintOf} from "../controlHintLabels";
import type {DeviceHint} from "../../../src/engine/input";

const TITLE_SCENE = "scenes/title.scene.json";

function hintIn(file: string, label: string): DeviceHint {
    return controlHintOf(MARBLE_PROJECT.directory, file, label);
}

export const MARBLE_HINTS = {
    title: hintIn(TITLE_SCENE, "titleHint"),
    levels: hintIn(TITLE_SCENE, "levelsHint"),
    attract: hintIn(TITLE_SCENE, "attractHint"),
    help: hintIn("prefabs/hud.prefab.json", "help"),
    pause: hintIn("prefabs/pauseMenu.prefab.json", "pauseHint"),
    results: hintIn("prefabs/results.prefab.json", "resultHint"),
    marathons: hintIn("prefabs/marathonChoice.prefab.json", "marathonChoiceHint"),
    records: hintIn("prefabs/recordsPanel.prefab.json", "recordsHint"),
    stats: hintIn("prefabs/statsPanel.prefab.json", "statsHint"),
    settings: hintIn("prefabs/settingsMenu.prefab.json", "settingsHint"),
    interstitial: hintIn("prefabs/marathonInterstitial.prefab.json", "marathonInterstitialHint"),
    ending: hintIn("prefabs/endingPanel.prefab.json", "endingHint"),
} as const;
