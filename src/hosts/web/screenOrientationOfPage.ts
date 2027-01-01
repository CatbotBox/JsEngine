import type {GameOrientation} from "../../engine/project/gameOrientation";
import {domOrientationPage} from "./domOrientationPage";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";
import {ScreenOrientationControl} from "./screenOrientationControl";

const controls = new WeakMap<PageHostContext["page"], ScreenOrientationControl>();

export function screenOrientationOf(context: PageHostContext): ScreenOrientationControl {
    const known = controls.get(context.page);
    if (known !== undefined) return known;
    const control = new ScreenOrientationControl(domOrientationPage(context.container));
    controls.set(context.page, control);
    return control;
}

export function uninstallScreenOrientation(context: PageHostContext): void {
    controls.get(context.page)?.uninstall();
    controls.delete(context.page);
}

function orientationPageFeature(orientation: GameOrientation): PageHostFeature {
    return {
        install: context => {
            screenOrientationOf(context).useProjectOrientation(orientation);
            return () => uninstallScreenOrientation(context);
        },
    };
}

export const LANDSCAPE_PAGE_FEATURE: PageHostFeature = orientationPageFeature("landscape");
export const PORTRAIT_PAGE_FEATURE: PageHostFeature = orientationPageFeature("portrait");
