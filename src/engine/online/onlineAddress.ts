export const ONLINE_FOLDER = "__online";
export const JSON_CONTENT_TYPE = "application/json";

const PATH_SEPARATOR = "/";

export function onlinePath(game: string, ...segments: readonly string[]): string {
    return [ONLINE_FOLDER, game, ...segments].join(PATH_SEPARATOR);
}
