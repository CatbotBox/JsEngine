import {dirname, join, posix} from "path";
import {decodePng} from "../../engine/assets/image/png";
import type {Inflate} from "../../engine/platform";
import {Color} from "../../engine/rendering/color";
import {CliError} from "../cliArguments";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {displayPath} from "../project";
import {centredOnSquare, onOpaqueBackground, resizedSquare} from "./squareImage";
import type {SquareImage} from "./squareImage";
import {APP_ICON_MASKABLE_FILE, APP_ICON_PNG_FILE, projectIconFilePath} from "./projectIcon";

export type HomeScreenIconPurpose = "any" | "maskable";

export interface HomeScreenIcon {
    readonly file: string;
    readonly sizePx: number;
    readonly purpose: HomeScreenIconPurpose;
}

export interface HomeScreenIconFile {
    readonly file: string;
    readonly image: SquareImage;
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

export interface IconReading {
    readonly fileSystem: ToolchainFileSystem;
    readonly inflate: Inflate;
}

const DERIVED_MASKABLE_SIZE_PX = 512;
const DERIVED_MASKABLE_ICON_FRACTION = 0.7;

function decodedIcon(file: string, {fileSystem, inflate}: IconReading): SquareImage {
    try {
        const {width, height, rgba} = decodePng(fileSystem.readBytes(file), {inflate});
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

function maskableIcon(iconFile: string, icon: SquareImage, reading: IconReading): SquareImage {
    const maskableFile = join(dirname(iconFile), APP_ICON_MASKABLE_FILE);
    return reading.fileSystem.exists(maskableFile) ? onOpaqueBackground(decodedIcon(maskableFile, reading), HOME_SCREEN_BACKGROUND) : derivedMaskable(icon);
}

export function homeScreenIconFiles(projectFolder: string, reading: IconReading): HomeScreenIconFile[] {
    const iconFile = projectIconFilePath(projectFolder, APP_ICON_PNG_FILE, reading.fileSystem);
    const any = decodedIcon(iconFile, reading), maskable = maskableIcon(iconFile, any, reading);
    return [
        ...HOME_SCREEN_ICONS.map(({file, sizePx, purpose}) => ({file, image: resizedSquare(purpose === "maskable" ? maskable : any, sizePx)})),
        {file: APPLE_TOUCH_ICON_FILE, image: resizedSquare(maskable, APPLE_TOUCH_ICON_SIZE_PX)},
    ];
}

export function isHomeScreenIcon(sitePath: string): boolean {
    return posix.basename(posix.dirname(sitePath)) === HOME_SCREEN_ICON_FOLDER;
}
