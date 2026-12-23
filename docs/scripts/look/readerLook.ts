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

export class ReaderLook extends Resource {
    public theme: ReaderTheme = READER_THEMES.dark;
}

export function readerLookOf(world: World): ReaderLook {
    const known = world.resources.tryGet(ReaderLook);
    if (known !== undefined) return known;
    const look = world.resources.insert(new ReaderLook());
    if (world.resources.tryGet(LaunchParameters)?.get(THEME_PARAMETER) === READER_THEMES.light) look.theme = READER_THEMES.light;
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
