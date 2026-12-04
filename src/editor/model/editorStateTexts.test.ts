import {describe, expect, test} from "../../engine/testing/harness";
import {closedFoldoutsText, parseClosedFoldouts} from "./closedFoldouts";
import {consoleTogglesOf, consoleTogglesText, DEFAULT_CONSOLE_TOGGLES, parseConsoleToggles} from "./consoleToggles";
import {ConsoleViewState} from "./consoleViewState";
import {snapStepChoicesOf} from "./snapSteps";
import {storedUiScale, uiScaleChoiceIndex, uiScaleChoices} from "./uiScaleChoices";

describe("remembered editor state texts", () => {
    test("console toggles round-trip the hidden levels and Collapse, and unreadable text is the defaults", () => {
        const view = new ConsoleViewState();
        view.toggleLevel("debug");
        view.toggleLevel("log");
        view.toggleCollapsed();
        const toggles = consoleTogglesOf(view);
        expect(toggles).toEqual({hiddenLevels: ["log", "debug"], collapsed: true});
        expect(parseConsoleToggles(consoleTogglesText(toggles))).toEqual(toggles);
        expect([parseConsoleToggles(null), parseConsoleToggles("{broken"), parseConsoleToggles("{\"hiddenLevels\":[\"shout\",\"warn\"]}")])
            .toEqual([DEFAULT_CONSOLE_TOGGLES, DEFAULT_CONSOLE_TOGGLES, {hiddenLevels: ["warn"], collapsed: false}]);
    });

    test("closed component foldouts are kept as sorted type names, ignoring anything that is not one", () => {
        const text = closedFoldoutsText(new Set(["Sprite", "Camera"]));
        expect(text).toBe("[\"Camera\",\"Sprite\"]");
        expect(parseClosedFoldouts(text)).toEqual(["Camera", "Sprite"]);
        expect([parseClosedFoldouts(null), parseClosedFoldouts("[1,\"Mesh\"]"), parseClosedFoldouts("nope")]).toEqual([[], ["Mesh"], []]);
    });

    test("UI scale choices find the nearest listed factor, and a stored scale falls back to 100%", () => {
        const choices = uiScaleChoices();
        expect(choices[uiScaleChoiceIndex(1.26)].label).toBe("125%");
        expect(choices[uiScaleChoiceIndex(1)].label).toBe("100%");
        expect([storedUiScale("{\"zoomFactor\":1.5}"), storedUiScale(null), storedUiScale("{\"zoomFactor\":9}")]).toEqual([1.5, 1, 1]);
    });

    test("snap step choices are the presets, with an unlisted current step sorted in", () => {
        expect(snapStepChoicesOf("rotateDegrees", 15)).toEqual([5, 10, 15, 30, 45, 90]);
        expect(snapStepChoicesOf("move3d", 0.75)).toEqual([0.1, 0.25, 0.5, 0.75, 1, 2]);
    });
});
