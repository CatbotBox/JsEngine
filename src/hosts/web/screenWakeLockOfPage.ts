import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {ScreenWakeLock} from "./screenWakeLock";
import type {WakeLockRequester} from "./screenWakeLock";

const SCREEN_KEPT_ON = true;
const locks = new WeakMap<PageHostContext["page"], ScreenWakeLock>();

export function screenWakeLockOf(context: PageHostContext): ScreenWakeLock {
    const known = locks.get(context.page);
    if (known !== undefined) return known;
    const document = context.container.ownerDocument;
    const requester = (document.defaultView ?? window).navigator.wakeLock as WakeLockRequester | undefined;
    const lock = new ScreenWakeLock(document, requester);
    locks.set(context.page, lock);
    return lock;
}

export function uninstallScreenWakeLock(context: PageHostContext): void {
    locks.get(context.page)?.uninstall();
    locks.delete(context.page);
}

function installKeepScreenOnPageFeature(context: PageHostContext): () => void {
    screenWakeLockOf(context).setWanted(SCREEN_KEPT_ON);
    return () => uninstallScreenWakeLock(context);
}

export const KEEP_SCREEN_ON_PAGE_FEATURE: PageHostFeature = {install: installKeepScreenOnPageFeature};
