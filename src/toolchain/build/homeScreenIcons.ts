import {existsSync, readFileSync} from "fs";
import {dirname, join, posix} from "path";
import {decodePng, encodePng} from "../../engine/assets/image/png";
import {Color} from "../../engine/rendering/color";
import {nodeDeflate, nodePlatform} from "../../hosts/terminal";
import {CliError} from "../cliArguments";
import {displayPath} from "../project";
import {centredOnSquare, onOpaqueBackground, resizedSquare} from "./squareImage";
import type {SquareImage} from "./squareImage";
import {APP_ICON_MASKABLE_FILE, APP_ICON_PNG_FILE, projectIconFilePath} from "./windowBuild";

export type HomeScreenIconPurpose = "any" | "maskable";

export interface HomeScreenIcon {
    readonly file: string;
    readonly sizePx: number;
    readonly purpose: HomeScreenIconPurpose;
}

export interface HomeScreenIconFile {
    readonly file: string;
    readonly png: Uint8Array;
}

export const HOME_SCREEN_BACKGROUND = Color.hex("#05070b");
export const HOME_SCREEN_ICON_FOLDER = "app-icons";
export const APPLE_TOUCH_ICON_FILE = posix.join(HOME_SCREEN_ICON_FOLDER, "apple-touch-180.png");
export const APPLE_TOUCH_ICON_SIZE_PX = 180;
export const HOME_SCREEN_ICONS: readonly HomeScreenIcon[] = [
    {file: posix.join(HOME_SCREEN_ICON_FOLDER, "any-192.png"), sizePx: 192, purpose: "any"},
    {file: posix.join(HOME_SCREEN_ICON_FOLDER, "any-512.png"), sizePx: 512, purpose: "any"},
    {file: posix.join(HOME_SCREEN_ICON_FOLDER, "maskable-512.png"), sizePx: 512, purpose: "maskable"},
];

const DERIVED_MASKABLE_SIZE_PX = 512;
const DERIVED_MASKABLE_ICON_FRACTION = 0.7;

function decodedIcon(file: string): SquareImage {
    try {
        const {width, height, rgba} = decodePng(readFileSync(file), nodePlatform());
        if (width === height) return {sizePx: width, rgba};
        throw new Error(`it is ${width} x ${height} px, and an icon has to be square`);
    } catch (error) {
        throw new CliError(`${displayPath(file)} cannot be a home screen icon: ${(error as Error).message}`);
    }
}

function derivedMaskable(icon: SquareImage): SquareImage {
    const drawn = resizedSquare(icon, Math.round(DERIVED_MASKABLE_SIZE_PX * DERIVED_MASKABLE_ICON_FRACTION));
    return centredOnSquare(drawn, DERIVED_MASKABLE_SIZE_PX, HOME_SCREEN_BACKGROUND);
}

function maskableIcon(iconFile: string, icon: SquareImage): SquareImage {
    const maskableFile = join(dirname(iconFile), APP_ICON_MASKABLE_FILE);
    return existsSync(maskableFile) ? onOpaqueBackground(decodedIcon(maskableFile), HOME_SCREEN_BACKGROUND) : derivedMaskable(icon);
}

function resizedPng(image: SquareImage, sizePx: number): Uint8Array {
    return encodePng(sizePx, sizePx, resizedSquare(image, sizePx).rgba, nodeDeflate);
}

export function homeScreenIconFiles(projectFolder: string): HomeScreenIconFile[] {
    const iconFile = projectIconFilePath(projectFolder, APP_ICON_PNG_FILE);
    const any = decodedIcon(iconFile), maskable = maskableIcon(iconFile, any);
    return [
        ...HOME_SCREEN_ICONS.map(({file, sizePx, purpose}) => ({file, png: resizedPng(purpose === "maskable" ? maskable : any, sizePx)})),
        {file: APPLE_TOUCH_ICON_FILE, png: resizedPng(maskable, APPLE_TOUCH_ICON_SIZE_PX)},
    ];
}

export function isHomeScreenIcon(sitePath: string): boolean {
    return posix.basename(posix.dirname(sitePath)) === HOME_SCREEN_ICON_FOLDER;
}
