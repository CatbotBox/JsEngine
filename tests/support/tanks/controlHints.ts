import {TANKS_PROJECT} from "../demoProjects";
import {controlHintOf} from "../controlHintLabels";
import type {DeviceHint} from "../../../src/engine/input";

function hintIn(file: string, label: string): DeviceHint {
    return controlHintOf(TANKS_PROJECT.directory, file, label);
}

export const TANKS_HINTS = {
    title: hintIn("scenes/title.scene.json", "titleHints"),
    pause: hintIn("prefabs/pauseMenu.prefab.json", "pauseHint"),
    results: hintIn("prefabs/resultsMenu.prefab.json", "resultsHint"),
    matchOver: hintIn("prefabs/versus/matchOver.prefab.json", "matchOverHint"),
    settings: hintIn("prefabs/settingsMenu.prefab.json", "settingsHint"),
    coopJoin: hintIn("prefabs/coopMenu.prefab.json", "coopJoinHint"),
    coopNotice: hintIn("prefabs/coopMenu.prefab.json", "coopNoticeHint"),
    tips: hintIn("prefabs/tips.prefab.json", "tipsLines"),
    tipsDismiss: hintIn("prefabs/tips.prefab.json", "tipsDismiss"),
} as const;
