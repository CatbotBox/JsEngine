import {LAUNCH_KEY_META_NAME} from "../../engine/project/launchKeyMetaName";

export interface LaunchKeyElement {
    getAttribute(name: string): string | null;
    remove(): void;
}

export interface LaunchKeyDocument {
    querySelector(selector: string): LaunchKeyElement | null;
}

const CONTENT_ATTRIBUTE = "content";

export function takeLaunchKey(page: LaunchKeyDocument): string | undefined {
    const element = page.querySelector(`meta[name="${LAUNCH_KEY_META_NAME}"]`);
    if (element === null) return undefined;
    element.remove();
    return element.getAttribute(CONTENT_ATTRIBUTE) ?? undefined;
}
