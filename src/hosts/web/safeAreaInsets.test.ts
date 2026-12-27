import {describe, expect, test} from "../../engine/testing/harness";
import {coveredContainerEdges, mountSafeAreaProbe, NO_SAFE_AREA_INSETS} from "./safeAreaInsets";
import type {SafeAreaInsets, SafeAreaProbeElement} from "./safeAreaInsets";
import type {TouchOverlayRect, TouchOverlaySize} from "./touchControlsDom";

const VIEWPORT: TouchOverlaySize = {widthPx: 844, heightPx: 390};
const INSETS: SafeAreaInsets = {leftPx: 59, topPx: 10, rightPx: 47, bottomPx: 21};
const FULL_PAGE: TouchOverlayRect = {left: 0, top: 0, width: VIEWPORT.widthPx, height: VIEWPORT.heightPx};

class FakeProbe implements SafeAreaProbeElement {
    public readonly style = {cssText: ""};
    public removed = false;

    public remove(): void {
        this.removed = true;
    }
}

describe("mountSafeAreaProbe", () => {
    function mounted(paddings: {paddingLeft: string, paddingTop: string, paddingRight: string, paddingBottom: string}) {
        const appended: FakeProbe[] = [];
        const page = {body: {append: (probe: FakeProbe) => void appended.push(probe)}, createElement: () => new FakeProbe()};
        return {appended, paddings, probe: mountSafeAreaProbe(page, () => paddings)};
    }

    test("reads the insets from the probe's computed padding each time, and removes the probe", () => {
        const {appended, paddings, probe} = mounted({paddingLeft: "59px", paddingTop: "10px", paddingRight: "47px", paddingBottom: "21px"});
        expect(probe.insets()).toEqual(INSETS);
        Object.assign(paddings, {paddingLeft: "0px", paddingTop: "59.5px", paddingRight: "0px", paddingBottom: "34px"});
        expect(probe.insets()).toEqual({leftPx: 0, topPx: 59.5, rightPx: 0, bottomPx: 34});
        expect(appended.map(({removed}) => removed)).toEqual([false]);
        probe.remove();
        expect(appended.map(({removed}) => removed)).toEqual([true]);
    });

    test("the probe is out of the page's flow, invisible, ignores the pointer and falls back to 0px", () => {
        const {cssText} = mounted({paddingLeft: "", paddingTop: "", paddingRight: "", paddingBottom: ""}).appended[0].style;
        const paddings = ["left", "top", "right", "bottom"].map(side => `padding-${side}: env(safe-area-inset-${side}, 0px)`);
        const declarations = ["position: fixed", "visibility: hidden", "pointer-events: none", ...paddings];
        expect(declarations.filter(declaration => !cssText.includes(declaration))).toEqual([]);
    });

    test("a padding without a number is no inset", () => {
        expect(mounted({paddingLeft: "", paddingTop: "", paddingRight: "", paddingBottom: ""}).probe.insets()).toEqual(NO_SAFE_AREA_INSETS);
    });
});

describe("coveredContainerEdges", () => {
    const CASES: [proves: string, container: TouchOverlayRect, insets: SafeAreaInsets, covered: SafeAreaInsets][] = [
        ["a container that fills the page is covered by the whole insets", FULL_PAGE, INSETS, INSETS],
        ["no insets cover nothing", FULL_PAGE, NO_SAFE_AREA_INSETS, NO_SAFE_AREA_INSETS],
        ["a container between columns wider than the insets is covered at top and bottom only", {...FULL_PAGE, left: 200, width: 444}, INSETS, {...INSETS, leftPx: 0, rightPx: 0}],
        ["a container that starts inside an inset is covered by the rest of it", {left: 20, top: 4, width: 804, height: 380}, INSETS, {leftPx: 39, topPx: 6, rightPx: 27, bottomPx: 15}],
        ["a container a fraction of a px larger than the viewport is not covered without insets", {left: -0.2, top: -0.2, width: 844.4, height: 390.4}, NO_SAFE_AREA_INSETS, NO_SAFE_AREA_INSETS],
        ["a container inside an inset is covered no further than its own size", {left: 0, top: 0, width: 40, height: 390}, INSETS, {...INSETS, leftPx: 40, rightPx: 0}],
    ];
    for (const [proves, container, insets, covered] of CASES) {
        test(proves, () => expect(coveredContainerEdges(container, VIEWPORT, insets)).toEqual(covered));
    }
});
