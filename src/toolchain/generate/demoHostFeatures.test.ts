import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {TERMINAL_MAIN_FILE, webPageMainFile, webWorkerMainFile} from "../projectLayout";
import {checkedProjectPaths} from "../projectSites";
import {REPO_ROOT} from "../repoPaths";
import {HOST_FEATURE_MAINS} from "./hostFeatureMains";

interface InstalledFeatures {
    readonly page: readonly string[];
    readonly worker: readonly string[];
    readonly terminal: readonly string[];
}

const EVERY_FEATURE = [...new Set(HOST_FEATURE_MAINS.flatMap(({page, pageDisplays, worker, terminal}) => [page, pageDisplays?.gpu, worker, terminal].flatMap(module => module === undefined ? [] : [module.name])))].sort();

const PLAYED_PAGE = ["GAMEPAD_PAGE_FEATURE", "KEEP_SCREEN_ON_PAGE_FEATURE", "LANDSCAPE_PAGE_FEATURE", "TOUCH_CONTROLS_PAGE_FEATURE", "WINDOW_PAGE_FEATURE", "webAudioPageFeature"];
const ONE_PLAYER: InstalledFeatures = {page: PLAYED_PAGE, worker: ["installDefaultUiFontText", "installPageHostCommands", "installSaveData"], terminal: ["installSaveData"]};
const CO_OP: InstalledFeatures = {
    page: PLAYED_PAGE,
    worker: ["installDefaultUiFontText", "installLocalGameServer", "installNetworkClient", "installPageHostCommands", "installSaveData"],
    terminal: ["installLocalGameServer", "installNetworkClient", "installSaveData"],
};

function withDevicePixels(features: InstalledFeatures): InstalledFeatures {
    return {...features, page: [...features.page, "gpuCanvasDisplayAtDevicePixels"].sort(), worker: [...features.worker, "installDevicePixelRatio"].sort()};
}

const EXPECTED: Readonly<Record<string, InstalledFeatures>> = {
    "demo/2d": {page: ["GAMEPAD_PAGE_FEATURE", "KEEP_SCREEN_ON_PAGE_FEATURE"], worker: ["installDefaultUiFontText", "installPageHostCommands"], terminal: []},
    "demo/3d": {page: ["KEEP_SCREEN_ON_PAGE_FEATURE"], worker: ["installDefaultUiFontText"], terminal: []},
    "demo/audio": {page: ["KEEP_SCREEN_ON_PAGE_FEATURE", "webAudioPageFeature"], worker: ["installDefaultUiFontText", "installPageHostCommands"], terminal: []},
    "demo/marble": withDevicePixels(ONE_PLAYER),
    "demo/shopkeeper": ONE_PLAYER,
    "demo/swarm": withDevicePixels(CO_OP),
    "demo/tanks": CO_OP,
    "demo/underworks": {
        page: ["GAMEPAD_PAGE_FEATURE", "KEEP_SCREEN_ON_PAGE_FEATURE", "TOUCH_CONTROLS_PAGE_FEATURE", "WINDOW_PAGE_FEATURE", "webAudioPageFeature"],
        worker: ["installDefaultUiFontText", "installNetworkClient", "installPageHostCommands", "installSaveData", "installWorldJoining"],
        terminal: ["installNetworkClient", "installSaveData", "installWorldJoining"],
    },
    "demo/widgets": {page: ["KEEP_SCREEN_ON_PAGE_FEATURE", "webAudioPageFeature"], worker: ["installDefaultUiFontText", "installPageHostCommands"], terminal: []},
    "src/editor/app": {
        page: ["GAMEPAD_PAGE_FEATURE", "HOST_FILES_PAGE_FEATURE", "WINDOW_PAGE_FEATURE", "gpuCanvasDisplayAtDevicePixels", "webAudioPageFeature"],
        worker: ["installDefaultUiFontText", "installDevicePixelRatio", "installLaunchParameters", "installPageHostCommands", "installSaveData"],
        terminal: ["installLaunchParameters", "installSaveData"],
    },
};

function installedIn(projectPath: string): InstalledFeatures {
    const featuresOf = (file: string): string[] => {
        const source = readFileSync(join(REPO_ROOT, projectPath, file), "utf8");
        return EVERY_FEATURE.filter(name => new RegExp(`\\b${name}\\b`).test(source));
    };
    return {page: featuresOf(webPageMainFile("gpu")), worker: featuresOf(webWorkerMainFile("gpu")), terminal: featuresOf(TERMINAL_MAIN_FILE)};
}

describe("what the hosts install for the sample projects", () => {
    test("is what each of them needs, no more and no less", () => {
        expect(Object.fromEntries(checkedProjectPaths().map(path => [path, installedIn(path)]))).toEqual(EXPECTED);
    });
});
