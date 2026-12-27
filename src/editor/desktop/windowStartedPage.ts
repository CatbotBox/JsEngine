import {AUTOSTART_DECLINED, AUTOSTART_QUERY_PARAMETER} from "../../engine/project/pageAutostart";

const QUERY_START = "?";
const NEXT_PARAMETER = "&";

export function pageStartedByItsWindow(page: string): string {
    const separator = page.includes(QUERY_START) ? NEXT_PARAMETER : QUERY_START;
    return `${page}${separator}${AUTOSTART_QUERY_PARAMETER}=${AUTOSTART_DECLINED}`;
}
