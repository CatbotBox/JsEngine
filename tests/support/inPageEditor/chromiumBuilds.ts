import {existsSync, readdirSync} from "fs";
import {homedir} from "os";
import {join} from "path";

const BUILDS_VARIABLE = "PLAYWRIGHT_BROWSERS_PATH";
const BUILD_FOLDERS: readonly string[] = [join(homedir(), ".cache", "ms-playwright"), join(homedir(), "Library", "Caches", "ms-playwright"), join(homedir(), "AppData", "Local", "ms-playwright")];
const BUILD_NAME = /^chromium-(\d+)$/;
const EXECUTABLES: readonly string[] = [
    "chrome-linux64/chrome",
    "chrome-linux/chrome",
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
    "chrome-win64/chrome.exe",
    "chrome-win/chrome.exe",
];

function revisionOf(name: string): number {
    return Number(BUILD_NAME.exec(name)?.[1]);
}

function newestBuildIn(folder: string): string | undefined {
    if (!existsSync(folder)) return undefined;
    const builds = readdirSync(folder).filter(name => BUILD_NAME.test(name)).sort((one, other) => revisionOf(other) - revisionOf(one));
    return builds.flatMap(build => EXECUTABLES.map(executable => join(folder, build, executable))).find(path => existsSync(path));
}

export function installedChromiumBuildOrNone(): string | undefined {
    const chosen = process.env[BUILDS_VARIABLE];
    for (const folder of chosen === undefined ? BUILD_FOLDERS : [chosen, ...BUILD_FOLDERS]) {
        const found = newestBuildIn(folder);
        if (found !== undefined) return found;
    }
    return undefined;
}
