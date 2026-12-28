import {AUTOSTART_DECLINED, AUTOSTART_QUERY_PARAMETER} from "../../engine/project/pageAutostart";

const QUERY_START = "?";
const NEXT_PARAMETER = "&";

export interface LoadingPage {
    on(event: "did-finish-load", listener: () => void): unknown;
}

export function startPageOnEveryLoad(page: LoadingPage, startLoadedPage: () => Promise<void>): Promise<void> {
    return new Promise((started, failed) => page.on("did-finish-load", () => void startLoadedPage().then(started, failed)));
}

export function pageStartedByItsWindow(page: string): string {
    const separator = page.includes(QUERY_START) ? NEXT_PARAMETER : QUERY_START;
    return `${page}${separator}${AUTOSTART_QUERY_PARAMETER}=${AUTOSTART_DECLINED}`;
}
