import {describe, expect, test} from "../testing/harness";
import {declaredTargets, isWebInstallable, PROJECT_TARGETS, serverPortOf, targetRenderDefaults} from "./projectTargets";
import type {ProjectTargets} from "./projectTargets";

describe("project targets", () => {
    test("the listed render targets are declared in target order, and every one when the manifest lists none", () => {
        expect(declaredTargets({terminal: {}, web: {}, server: {}})).toEqual(["web", "terminal"]);
        for (const targets of [undefined, {server: {port: 0}}]) expect(declaredTargets(targets)).toEqual([...PROJECT_TARGETS]);
    });

    test("the server port defaults to 7777, and 0 means any free port", () => {
        expect([serverPortOf({}), serverPortOf({port: 0})]).toEqual([7777, 0]);
    });

    test("a web page can be installed unless its manifest says otherwise", () => {
        expect([undefined, {}, {web: {}}, {web: {installable: true}}, {web: {installable: false}}].map(isWebInstallable)).toEqual([true, true, true, true, false]);
    });

    test("a target's own settings win, and the others keep the backend their launches default to", () => {
        const targets: ProjectTargets = {web: {backend: "cells"}, window: {backend: "gpu", pixelScale: 3}};
        expect(PROJECT_TARGETS.map(target => targetRenderDefaults(targets, target))).toEqual([{backend: "cells"}, {backend: "gpu", pixelScale: 3}, {backend: "cells"}]);
        expect(PROJECT_TARGETS.map(target => targetRenderDefaults(undefined, target))).toEqual([{backend: "pixels"}, {backend: "pixels"}, {backend: "cells"}]);
    });
});
