import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import type {TextColor} from "@jsengine/engine/rendering";
import type {SideMenu} from "../shell/shellLayout";
import {DocsColours} from "../../generated/resources";
import type {DocsPalette} from "../../generated/resources";

export type ReaderTheme = "dark" | "light";
export type InkName = keyof DocsPalette;

export const READER_THEMES: Readonly<Record<ReaderTheme, ReaderTheme>> = {dark: "dark", light: "light"};

const THEME_PARAMETER = "theme";
const MOTION_PARAMETER = "motion";
const REDUCED_MOTION = "reduced";
const MENU_PARAMETER = "menu";
const HIDDEN_MENU: SideMenu = "hidden";

export class ReaderLook extends Resource {
    public theme: ReaderTheme = READER_THEMES.dark;
    public movesLess = false;
    public sideMenu: SideMenu = "shown";
}

export function readerLookOf(world: World): ReaderLook {
    const known = world.resources.tryGet(ReaderLook);
    if (known !== undefined) return known;
    const look = world.resources.insert(new ReaderLook());
    const launch = world.resources.tryGet(LaunchParameters);
    if (launch?.get(THEME_PARAMETER) === READER_THEMES.light) look.theme = READER_THEMES.light;
    look.movesLess = launch?.get(MOTION_PARAMETER) === REDUCED_MOTION;
    if (launch?.get(MENU_PARAMETER) === HIDDEN_MENU) look.sideMenu = HIDDEN_MENU;
    return look;
}

export function otherTheme(theme: ReaderTheme): ReaderTheme {
    return theme === READER_THEMES.dark ? READER_THEMES.light : READER_THEMES.dark;
}

export function paletteOf(world: World): Readonly<DocsPalette> {
    return world.resources.get(DocsColours)[readerLookOf(world).theme];
}

export function inkOf(palette: Readonly<DocsPalette>, name: string): TextColor | undefined {
    return palette[name as InkName];
}
