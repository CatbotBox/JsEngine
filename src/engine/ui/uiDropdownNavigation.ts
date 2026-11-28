import {Key} from "../input/key";
import {FIRST_DROPDOWN_OPTION} from "./uiDropdownSelection";

const STEP = 1;

export function navigatedOption(key: Key, current: number, count: number, pageRows: number): number | undefined {
    if (count === 0) return undefined;
    const last = count - 1;
    const from = Math.min(current, last);
    switch (key) {
        case Key.Up:
            return Math.max(FIRST_DROPDOWN_OPTION, from - STEP);
        case Key.Down:
            return Math.min(last, from + STEP);
        case Key.PageUp:
            return Math.max(FIRST_DROPDOWN_OPTION, from - pageRows);
        case Key.PageDown:
            return Math.min(last, Math.max(FIRST_DROPDOWN_OPTION, from) + pageRows);
        case Key.Home:
            return FIRST_DROPDOWN_OPTION;
        case Key.End:
            return last;
        default:
            return undefined;
    }
}
