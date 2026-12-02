const XTERM_GNOME_FUNCTION_KEY_NAMES: Readonly<Record<string, string>> = {
    "[P": "f1", "[Q": "f2", "[R": "f3", "[S": "f4",
    "OP": "f1", "OQ": "f2", "OR": "f3", "OS": "f4",
};
const XTERM_RXVT_FUNCTION_KEY_NAMES: Readonly<Record<string, string>> = {
    "[11~": "f1", "[12~": "f2", "[13~": "f3", "[14~": "f4",
};
const BRACKETED_PASTE_NAMES: Readonly<Record<string, string>> = {
    "[200~": "paste-start", "[201~": "paste-end",
};
const CYGWIN_LIBUV_FUNCTION_KEY_NAMES: Readonly<Record<string, string>> = {
    "[[A": "f1", "[[B": "f2", "[[C": "f3", "[[D": "f4", "[[E": "f5",
};
const COMMON_FUNCTION_KEY_NAMES: Readonly<Record<string, string>> = {
    "[15~": "f5", "[17~": "f6", "[18~": "f7", "[19~": "f8", "[20~": "f9", "[21~": "f10", "[23~": "f11", "[24~": "f12",
};
const XTERM_GNOME_CURSOR_KEY_NAMES: Readonly<Record<string, string>> = {
    "[A": "up", "[B": "down", "[C": "right", "[D": "left", "[E": "clear", "[F": "end", "[H": "home",
    "OA": "up", "OB": "down", "OC": "right", "OD": "left", "OE": "clear", "OF": "end", "OH": "home",
};
const XTERM_RXVT_EDITING_KEY_NAMES: Readonly<Record<string, string>> = {
    "[1~": "home", "[2~": "insert", "[3~": "delete", "[4~": "end", "[5~": "pageup", "[6~": "pagedown",
};
const PUTTY_PAGE_KEY_NAMES: Readonly<Record<string, string>> = {
    "[[5~": "pageup", "[[6~": "pagedown",
};
const RXVT_HOME_END_NAMES: Readonly<Record<string, string>> = {
    "[7~": "home", "[8~": "end",
};

export const NAMES_BY_CODE: Readonly<Record<string, string>> = {
    ...XTERM_GNOME_FUNCTION_KEY_NAMES,
    ...XTERM_RXVT_FUNCTION_KEY_NAMES,
    ...BRACKETED_PASTE_NAMES,
    ...CYGWIN_LIBUV_FUNCTION_KEY_NAMES,
    ...COMMON_FUNCTION_KEY_NAMES,
    ...XTERM_GNOME_CURSOR_KEY_NAMES,
    ...XTERM_RXVT_EDITING_KEY_NAMES,
    ...PUTTY_PAGE_KEY_NAMES,
    ...RXVT_HOME_END_NAMES,
};

export const RXVT_NAMES_WITH_MODIFIER_BY_CODE: Readonly<Record<string, {name: string, modifier: "shift" | "ctrl"}>> = {
    "[a": {name: "up", modifier: "shift"}, "[b": {name: "down", modifier: "shift"},
    "[c": {name: "right", modifier: "shift"}, "[d": {name: "left", modifier: "shift"},
    "[e": {name: "clear", modifier: "shift"},
    "[2$": {name: "insert", modifier: "shift"}, "[3$": {name: "delete", modifier: "shift"},
    "[5$": {name: "pageup", modifier: "shift"}, "[6$": {name: "pagedown", modifier: "shift"},
    "[7$": {name: "home", modifier: "shift"}, "[8$": {name: "end", modifier: "shift"},
    "Oa": {name: "up", modifier: "ctrl"}, "Ob": {name: "down", modifier: "ctrl"},
    "Oc": {name: "right", modifier: "ctrl"}, "Od": {name: "left", modifier: "ctrl"},
    "Oe": {name: "clear", modifier: "ctrl"},
    "[2^": {name: "insert", modifier: "ctrl"}, "[3^": {name: "delete", modifier: "ctrl"},
    "[5^": {name: "pageup", modifier: "ctrl"}, "[6^": {name: "pagedown", modifier: "ctrl"},
    "[7^": {name: "home", modifier: "ctrl"}, "[8^": {name: "end", modifier: "ctrl"},
    "[Z": {name: "tab", modifier: "shift"},
};
