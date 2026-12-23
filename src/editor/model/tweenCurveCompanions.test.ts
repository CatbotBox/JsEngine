import type {Entity} from "../../engine/core";
import {describe, expect, test} from "../../engine/testing/harness";
import {
    curveCompanionChangesOf,
    curveCompanionOf,
    isCurveCompanion,
    isTweenTypeName,
    tweenOfCurveCompanion,
} from "./tweenCurveCompanions";

const FIRST = 3 as Entity;
const SECOND = 7 as Entity;
const KNOWN: ReadonlySet<string> = new Set(["TweenPosition", "TweenPositionCurve", "TweenScale", "TweenUiImageTint", "TweenUiImageTintCurve", "LocalPosition", "TweenCurveComponent", "Curve"]);

describe("tween curve companions", () => {
    test("a tween's companion is its name plus Curve, only when that schema is registered", () => {
        expect(curveCompanionOf("TweenPosition", KNOWN)).toBe("TweenPositionCurve");
        expect(curveCompanionOf("TweenUiImageTint", KNOWN)).toBe("TweenUiImageTintCurve");
        expect(curveCompanionOf("TweenScale", KNOWN)).toBe(undefined);
        expect(curveCompanionOf("LocalPosition", KNOWN)).toBe(undefined);
        expect([isTweenTypeName("TweenPosition", KNOWN), isTweenTypeName("TweenScale", KNOWN), isTweenTypeName("TweenPositionCurve", KNOWN)]).toEqual([true, false, false]);
    });

    test("a companion is a registered Tween…Curve schema whose tween is registered too", () => {
        expect(tweenOfCurveCompanion("TweenPositionCurve", KNOWN)).toBe("TweenPosition");
        expect(tweenOfCurveCompanion("TweenScaleCurve", KNOWN)).toBe(undefined);
        expect(tweenOfCurveCompanion("TweenCurveComponent", KNOWN)).toBe(undefined);
        expect(tweenOfCurveCompanion("Curve", KNOWN)).toBe(undefined);
        expect([isCurveCompanion("TweenUiImageTintCurve", KNOWN), isCurveCompanion("TweenPosition", KNOWN)]).toEqual([true, false]);
    });

    test("ease edits on tweens with a companion ask for it while the ease is Curve and drop it otherwise; other edits ask nothing", () => {
        expect(curveCompanionChangesOf([
            {entity: FIRST, typeName: "TweenPosition", key: "ease", after: "Curve"},
            {entity: SECOND, typeName: "TweenPosition", key: "ease", after: "SineIn"},
            {entity: FIRST, typeName: "TweenPosition", key: "durationMs", after: 100},
            {entity: FIRST, typeName: "TweenScale", key: "ease", after: "Curve"},
        ], KNOWN)).toEqual([
            {entity: FIRST, typeName: "TweenPositionCurve", present: true},
            {entity: SECOND, typeName: "TweenPositionCurve", present: false},
        ]);
    });

    test("the last of several ease edits on one tween decides its companion", () => {
        expect(curveCompanionChangesOf([
            {entity: FIRST, typeName: "TweenPosition", key: "ease", after: "Curve"},
            {entity: FIRST, typeName: "TweenPosition", key: "ease", after: "Linear"},
        ], KNOWN)).toEqual([{entity: FIRST, typeName: "TweenPositionCurve", present: false}]);
    });
});
