import {browserFullscreenSwitch} from "./browserFullscreenSwitch";
import type {HeldOrientation, OrientationLocker, OrientationNoticeOffer, OrientationPage} from "./screenOrientationControl";
import {PAGE_NOTICE_CLASSES, PAGE_NOTICE_STYLE_SHEET, pageNoticeLine, pageNoticeOf} from "./pageNotice";
import type {PageNoticeFactory} from "./pageNotice";

export const ORIENTATION_NOTICE_TITLES: Readonly<Record<HeldOrientation, string>> = {
    landscape: "Best played in landscape or on desktop",
    portrait: "Best played upright or on desktop",
};
export const ORIENTATION_NOTICE_DETAILS: Readonly<Record<HeldOrientation, string>> = {
    landscape: "Turn your phone sideways to play",
    portrait: "Turn your phone upright to play",
};
export const ORIENTATION_NOTICE_FULLSCREEN: Readonly<Record<HeldOrientation, string>> = {
    landscape: "Play fullscreen in landscape",
    portrait: "Play fullscreen in portrait",
};
export const ORIENTATION_NOTICE_DISMISS = "Play anyway";

const DIV = "div";
const STYLE = "style";
const COARSE_POINTER_QUERY = "(pointer: coarse)";
const HOME_SCREEN_APP_QUERY = "(display-mode: standalone)";
const HOME_SCREEN_FULLSCREEN_APP_QUERY = "(display-mode: fullscreen)";
const VISIBLE = "visible";
const CANCELABLE = {passive: false} as const;

function matches(view: Window, query: string): boolean {
    return typeof view.matchMedia === "function" && view.matchMedia(query).matches;
}

function isHomeScreenApp(view: Window & typeof globalThis): boolean {
    const standalone = (view.navigator as {readonly standalone?: boolean}).standalone === true;
    const fullscreenApp = view.document.fullscreenElement === null && matches(view, HOME_SCREEN_FULLSCREEN_APP_QUERY);
    return standalone || fullscreenApp || matches(view, HOME_SCREEN_APP_QUERY);
}

function lockerOf(view: Window): OrientationLocker | undefined {
    const orientation = view.screen?.orientation as (Partial<OrientationLocker> & ScreenOrientation) | undefined;
    return typeof orientation?.lock === "function" && typeof orientation.unlock === "function" ? orientation as OrientationLocker : undefined;
}

function isShapedAgainst(orientation: HeldOrientation, widthPx: number, heightPx: number): boolean {
    return orientation === "landscape" ? heightPx > widthPx : widthPx > heightPx;
}

function listening(target: EventTarget, types: readonly string[], listener: () => void): () => void {
    for (const type of types) target.addEventListener(type, listener);
    return () => {
        for (const type of types) target.removeEventListener(type, listener);
    };
}

function keepFromGame(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
}

function stopAtButton(event: Event): void {
    event.stopPropagation();
}

function noticeButton(page: PageNoticeFactory<HTMLElement>, text: string, press: () => void): HTMLElement {
    const button = pageNoticeLine(page, PAGE_NOTICE_CLASSES.noticeDismiss, text);
    for (const type of ["pointerdown", "mousedown", "touchstart"]) button.addEventListener(type, stopAtButton);
    button.addEventListener("click", event => {
        keepFromGame(event);
        press();
    });
    return button;
}

export function domOrientationPage(container: HTMLElement): OrientationPage {
    const document = container.ownerDocument;
    const view = document.defaultView ?? window;
    const factory: PageNoticeFactory<HTMLElement> = {createElement: () => document.createElement(DIV), append: (parent, child) => parent.append(child)};
    const showNotice = (offer: OrientationNoticeOffer): (() => void) => {
        const style = document.createElement(STYLE);
        style.textContent = PAGE_NOTICE_STYLE_SHEET;
        document.head.append(style);
        const {orientation, goFullscreenOrNone} = offer;
        const buttons = [
            ...(goFullscreenOrNone === undefined ? [] : [noticeButton(factory, ORIENTATION_NOTICE_FULLSCREEN[orientation], goFullscreenOrNone)]),
            noticeButton(factory, ORIENTATION_NOTICE_DISMISS, () => offer.dismiss()),
        ];
        const notice = pageNoticeOf(factory, {title: ORIENTATION_NOTICE_TITLES[orientation], details: [ORIENTATION_NOTICE_DETAILS[orientation]]}, buttons);
        notice.classList.add(PAGE_NOTICE_CLASSES.noticeShown);
        for (const type of ["pointerdown", "mousedown", "touchstart", "contextmenu"]) notice.addEventListener(type, keepFromGame, CANCELABLE);
        container.after(notice);
        return () => {
            notice.remove();
            style.remove();
        };
    };
    return {
        lockerOrNone: lockerOf(view),
        fullscreen: browserFullscreenSwitch(document, view),
        isHomeScreenApp: () => isHomeScreenApp(view),
        isPhone: () => matches(view, COARSE_POINTER_QUERY),
        isHeldAgainst: orientation => {
            const screenType = view.screen?.orientation?.type;
            const screenAgrees = screenType === undefined || !screenType.startsWith(orientation);
            return screenAgrees && isShapedAgainst(orientation, view.innerWidth, view.innerHeight);
        },
        showNotice,
        onViewChange: listener => {
            const stops = [listening(view, ["resize", "orientationchange"], listener)];
            const screenOrientation = view.screen?.orientation;
            if (screenOrientation !== undefined) stops.push(listening(screenOrientation, ["change"], listener));
            return () => {
                for (const stop of stops) stop();
            };
        },
        onShownAgain: listener => listening(document, ["visibilitychange"], () => {
            if (document.visibilityState === VISIBLE) listener();
        }),
    };
}
