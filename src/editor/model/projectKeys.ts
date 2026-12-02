export type ProjectKeyAction = "remove" | "rename" | "activate" | "duplicate" | "selectAll";

const KEY_DELETE = "Delete";
const KEY_RENAME = "F2";
const KEY_ENTER = "Enter";
const KEY_DUPLICATE = "d";
const KEY_SELECT_ALL = "a";

export function projectKeyAction(key: string, commandKey: boolean): ProjectKeyAction | undefined {
    if (key === KEY_DELETE && !commandKey) return "remove";
    if (key === KEY_RENAME) return "rename";
    if (key === KEY_ENTER) return "activate";
    if (commandKey && key.toLowerCase() === KEY_DUPLICATE) return "duplicate";
    if (commandKey && key.toLowerCase() === KEY_SELECT_ALL) return "selectAll";
    return undefined;
}
