import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import type {TextColor} from "@jsengine/engine/rendering";
import {DocsColours} from "../../generated/config";
import type {DocsPalette} from "../../generated/config";

export type ReaderTheme = "dark" | "light";
export type InkName = keyof DocsPalette;

export const READER_THEMES: Readonly<Record<ReaderTheme, ReaderTheme>> = {dark: "dark", light: "light"};

const THEME_PARAMETER = "theme";
const MOTION_PARAMETER = "motion";
const REDUCED_MOTION = "reduced";

export class ReaderLook extends Resource {
    public theme: ReaderTheme = READER_THEMES.dark;
    public movesLess = false;
}

export function readerLookOf(world: World): ReaderLook {
    const known = world.resources.tryGet(ReaderLook);
    if (known !== undefined) return known;
    const look = world.resources.insert(new ReaderLook());
    const launch = world.resources.tryGet(LaunchParameters);
    if (launch?.get(THEME_PARAMETER) === READER_THEMES.light) look.theme = READER_THEMES.light;
    look.movesLess = launch?.get(MOTION_PARAMETER) === REDUCED_MOTION;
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
