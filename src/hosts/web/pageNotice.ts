export const SAFE_TOP = "env(safe-area-inset-top, 0px)";
export const SAFE_LEFT = "env(safe-area-inset-left, 0px)";
export const SAFE_RIGHT = "env(safe-area-inset-right, 0px)";
export const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)";

export const PAGE_NOTICE_CLASSES = {
    notice: "jsengine-page-notice",
    noticeShown: "jsengine-page-notice-shown",
    noticeTitle: "jsengine-page-notice-title",
    noticeDetail: "jsengine-page-notice-detail",
    noticeDismiss: "jsengine-page-notice-dismiss",
    noticeSmallPrint: "jsengine-page-notice-small-print",
} as const;

const NOTICE_Z_INDEX = 6;
const NOTICE_DETAIL_MAX_REM = 34;
const NOTICE_PADDING = "2rem";
const BORDER_PX = 2;
const PILL_RADIUS_PX = 999;

function paddingInsideSafeArea(ownPadding: string): string {
    return [SAFE_TOP, SAFE_RIGHT, SAFE_BOTTOM, SAFE_LEFT].map(inset => `max(${ownPadding}, ${inset})`).join(" ");
}

export const PAGE_NOTICE_STYLE_SHEET = `
.${PAGE_NOTICE_CLASSES.notice} {
    position: fixed;
    inset: 0;
    z-index: ${NOTICE_Z_INDEX};
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    padding: ${paddingInsideSafeArea(NOTICE_PADDING)};
    box-sizing: border-box;
    background: rgba(5, 7, 11, 0.94);
    color: #d8dee9;
    font: 1rem / 1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
    text-align: center;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
}
.${PAGE_NOTICE_CLASSES.notice}.${PAGE_NOTICE_CLASSES.noticeShown} {
    display: flex;
}
.${PAGE_NOTICE_CLASSES.noticeTitle} {
    font-size: 1.3rem;
    font-weight: 600;
    color: #fff;
}
.${PAGE_NOTICE_CLASSES.noticeDetail} {
    max-width: ${NOTICE_DETAIL_MAX_REM}rem;
    color: #aab4c3;
}
.${PAGE_NOTICE_CLASSES.noticeSmallPrint} {
    color: #8b96a8;
    font-size: 0.75rem;
}
.${PAGE_NOTICE_CLASSES.noticeDismiss} {
    margin-top: 0.5rem;
    padding: 0.6rem 1.4rem;
    border: ${BORDER_PX}px solid rgba(255, 255, 255, 0.5);
    border-radius: ${PILL_RADIUS_PX}px;
    color: #fff;
    font-weight: 600;
}
`;

export interface PageNoticeElement {
    className: string;
    textContent: string | null;
}

export interface PageNoticeFactory<E extends PageNoticeElement> {
    createElement(): E;
    append(parent: E, child: E): void;
}

export interface PageNoticeContent {
    readonly title: string;
    readonly details: readonly string[];
    readonly smallPrint?: string;
}

export function pageNoticeLine<E extends PageNoticeElement>(page: PageNoticeFactory<E>, className: string, text: string): E {
    const line = page.createElement();
    line.className = className;
    line.textContent = text;
    return line;
}

export function pageNoticeOf<E extends PageNoticeElement>(page: PageNoticeFactory<E>, content: PageNoticeContent, buttons: readonly E[]): E {
    const notice = page.createElement();
    notice.className = PAGE_NOTICE_CLASSES.notice;
    const lines = [
        pageNoticeLine(page, PAGE_NOTICE_CLASSES.noticeTitle, content.title),
        ...content.details.map(detail => pageNoticeLine(page, PAGE_NOTICE_CLASSES.noticeDetail, detail)),
        ...(content.smallPrint === undefined ? [] : [pageNoticeLine(page, PAGE_NOTICE_CLASSES.noticeSmallPrint, content.smallPrint)]),
    ];
    for (const child of [...lines, ...buttons]) page.append(notice, child);
    return notice;
}
