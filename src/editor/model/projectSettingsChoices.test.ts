import {describe, expect, test} from "../../engine/testing/harness";
import {inputBindingChoices, inputBindingLabel, KEY_GROUP, PAD_STICK_GROUP} from "./inputBindingChoices";
import {backendChoices, listFieldText, listFieldValues, NO_CHOICE, splashImageChoices, startSceneChoices} from "./projectSettingsChoices";
import {MISSING_SUFFIX, NO_SPLASH_IMAGE_LABEL, NO_START_SCENE_LABEL, UNSUPPORTED_SUFFIX} from "./projectSettingsTexts";

describe("project settings choices (shared by both Project Settings windows)", () => {
    test("start scene choices put none first, a missing current scene next, then the project's scenes sorted", () => {
        const files = new Set(["scenes/b.scene.json", "a.scene.json", "scripts/game.ts"]);
        expect(startSceneChoices(files, "scenes/gone.scene.json")).toEqual([
            {value: NO_CHOICE, label: NO_START_SCENE_LABEL},
            {value: "scenes/gone.scene.json", label: `scenes/gone.scene.json${MISSING_SUFFIX}`},
            {value: "a.scene.json", label: "a.scene.json"},
            {value: "scenes/b.scene.json", label: "scenes/b.scene.json"},
        ]);
        expect(startSceneChoices(files, "a.scene.json").length).toBe(3);
    });

    test("splash image choices put none first, a missing current image next, then the project's images and patterns sorted", () => {
        const files = new Set(["art/logo.PNG", "art/title.pattern.json", "sounds/hit.wav", "scenes/a.scene.json"]);
        expect(splashImageChoices(files, "art/gone.png")).toEqual([
            {value: NO_CHOICE, label: NO_SPLASH_IMAGE_LABEL},
            {value: "art/gone.png", label: `art/gone.png${MISSING_SUFFIX}`},
            {value: "art/logo.PNG", label: "art/logo.PNG"},
            {value: "art/title.pattern.json", label: "art/title.pattern.json"},
        ]);
        expect(splashImageChoices(files, "").length).toBe(3);
    });

    test("backend choices offer the target's default, its backends and an unsupported current one", () => {
        expect(backendChoices("window", "").map(choice => choice.value)).toEqual(["", "cells", "pixels", "gpu"]);
        expect(backendChoices("terminal", "pixels").map(choice => choice.label)).toEqual(["Default (cells)", "cells", `pixels${UNSUPPORTED_SUFFIX}`]);
    });

    test("list fields read comma-separated names and write them back the same way", () => {
        expect(listFieldValues(" MotionSystem, ,TweenSystem ")).toEqual(["MotionSystem", "TweenSystem"]);
        expect(listFieldText(["A", "B"])).toBe("A, B");
    });

    test("binding choices cover keys, mouse buttons, pad buttons and pad sticks, labelled as the bindings show", () => {
        const choices = inputBindingChoices();
        const space = choices.find(choice => choice.label === "Space");
        expect([space?.group, space?.binding]).toEqual([KEY_GROUP, {kind: "key", key: "Space"}]);
        const stick = choices.find(choice => choice.group === PAD_STICK_GROUP);
        expect(stick !== undefined && inputBindingLabel(stick.binding) === stick.label).toBe(true);
        expect(new Set(choices.map(choice => choice.group)).size).toBe(4);
    });
});
