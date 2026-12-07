export const UI_FONT_MANIFEST_KEY = "uiFont";

export type ProjectUiFont = "system" | "pixel";

export const PROJECT_UI_FONTS: Readonly<Record<ProjectUiFont, ProjectUiFont>> = {system: "system", pixel: "pixel"};

function isProjectUiFont(value: unknown): value is ProjectUiFont {
    return Object.values(PROJECT_UI_FONTS).some(font => font === value);
}

export function uiFontProblems(value: unknown): {readonly uiFont?: ProjectUiFont, readonly problems: string[]} {
    if (value === undefined) return {problems: []};
    if (isProjectUiFont(value)) return {uiFont: value, problems: []};
    const fonts = Object.values(PROJECT_UI_FONTS).map(font => JSON.stringify(font)).join(" or ");
    return {problems: [`"${UI_FONT_MANIFEST_KEY}" must be ${fonts} when present (UI text on the pixels and gpu backends), got ${JSON.stringify(value)}`]};
}
