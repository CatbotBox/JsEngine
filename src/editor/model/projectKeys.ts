export type ProjectKeyAction = "remove" | "rename" | "activate" | "duplicate" | "selectAll";

const KEY_DELETE = "delete";
const KEY_RENAME = "f2";
const ENTER_KEYS: ReadonlySet<string> = new Set(["enter", "return"]);
const KEY_DUPLICATE = "d";
const KEY_SELECT_ALL = "a";

export function projectKeyAction(key: string, commandKey: boolean): ProjectKeyAction | undefined {
    const lower = key.toLowerCase();
    if (lower === KEY_DELETE && !commandKey) return "remove";
    if (lower === KEY_RENAME) return "rename";
    if (ENTER_KEYS.has(lower)) return "activate";
    if (commandKey && lower === KEY_DUPLICATE) return "duplicate";
    if (commandKey && lower === KEY_SELECT_ALL) return "selectAll";
    return undefined;
}
