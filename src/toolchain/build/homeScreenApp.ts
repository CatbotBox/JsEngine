import {mkdirSync, writeFileSync} from "fs";
import {join} from "path";
import {DEFAULT_GAME_ORIENTATION} from "../../engine/project/gameOrientation";
import type {GameOrientation} from "../../engine/project/gameOrientation";
import {hexColorText} from "../../engine/rendering/hexColor";
import {HOME_SCREEN_BACKGROUND, HOME_SCREEN_ICON_FOLDER, HOME_SCREEN_ICONS, homeScreenIconFiles} from "./homeScreenIcons";
import type {HomeScreenIconPurpose} from "./homeScreenIcons";

export interface HomeScreenProject {
    readonly folder: string;
    readonly slug: string;
    readonly name: string;
    readonly orientation?: GameOrientation;
}

interface ManifestIcon {
    readonly src: string;
    readonly sizes: string;
    readonly type: string;
    readonly purpose: HomeScreenIconPurpose;
}

export interface HomeScreenManifest {
    readonly name: string;
    readonly short_name: string;
    readonly id: string;
    readonly start_url: string;
    readonly scope: string;
    readonly display: string;
    readonly orientation?: Exclude<GameOrientation, "any">;
    readonly background_color: string;
    readonly theme_color: string;
    readonly icons: readonly ManifestIcon[];
}

export const HOME_SCREEN_MANIFEST_FILE = "app.webmanifest";
const PROJECT_SITE_FOLDER = "./";
const PNG_CONTENT_TYPE = "image/png";
const MANIFEST_INDENT_SPACES = 2;

export function homeScreenManifest({name, slug, orientation = DEFAULT_GAME_ORIENTATION}: Pick<HomeScreenProject, "name" | "slug" | "orientation">): HomeScreenManifest {
    const background = hexColorText(HOME_SCREEN_BACKGROUND);
    return {
        name,
        short_name: name,
        id: `${slug}/`,
        start_url: PROJECT_SITE_FOLDER,
        scope: PROJECT_SITE_FOLDER,
        display: "fullscreen",
        ...(orientation === "any" ? {} : {orientation}),
        background_color: background,
        theme_color: background,
        icons: HOME_SCREEN_ICONS.map(({file, sizePx, purpose}) => ({src: file, sizes: `${sizePx}x${sizePx}`, type: PNG_CONTENT_TYPE, purpose})),
    };
}

export function writeHomeScreenApp(project: HomeScreenProject, siteFolder: string): void {
    writeFileSync(join(siteFolder, HOME_SCREEN_MANIFEST_FILE), `${JSON.stringify(homeScreenManifest(project), null, MANIFEST_INDENT_SPACES)}\n`);
    mkdirSync(join(siteFolder, HOME_SCREEN_ICON_FOLDER), {recursive: true});
    for (const {file, png} of homeScreenIconFiles(project.folder)) writeFileSync(join(siteFolder, file), png);
}
