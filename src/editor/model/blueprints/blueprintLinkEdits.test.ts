import {describe, expect, test} from "../../../engine/testing/harness";
import {linksOf} from "./blueprintGraphJson";
import {linksAfterConnecting, linksInto, withConnection, withoutLink} from "./blueprintLinkEdits";
import {sampleState} from "./blueprintTestGraph";

describe("blueprint link edits", () => {
    test("an execution output takes one link, so connecting it again replaces its old target", () => {
        const links = linksAfterConnecting([["tick.then", "print.in"], ["print.then", "x.in"]], {from: {nodeId: "tick", pin: "then"}, to: {nodeId: "other", pin: "in"}, kind: "exec"});
        expect(links).toEqual([["print.then", "x.in"], ["tick.then", "other.in"]]);
    });

    test("a data input takes one link, so connecting into it replaces its old source while a data output fans out", () => {
        const links = linksAfterConnecting([["add.value", "print.value"], ["add.value", "other.a"]], {from: {nodeId: "amount", pin: "value"}, to: {nodeId: "print", pin: "value"}, kind: "data"});
        expect(links).toEqual([["add.value", "other.a"], ["amount.value", "print.value"]]);
    });

    test("connecting a link that exists changes nothing, and disconnecting removes just that link", () => {
        const state = sampleState();
        expect(withConnection(state, {from: {nodeId: "tick", pin: "then"}, to: {nodeId: "print", pin: "in"}, kind: "exec"})).toBe(state);
        expect(linksOf(withoutLink(state, ["tick.then", "print.in"]))).toEqual([["add.value", "print.value"]]);
        expect(linksInto(state, {nodeId: "print", pin: "value"})).toEqual([["add.value", "print.value"]]);
    });
});
