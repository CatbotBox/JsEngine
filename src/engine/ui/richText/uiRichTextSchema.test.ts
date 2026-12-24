import {describe, expect, test} from "../../testing/harness";
import {engineRegistry} from "../../testing/engineRegistry";
import {savedAndLoaded} from "../../testing/worldRoundTrip";
import {TextColor} from "../../rendering/textColor";
import {UiRichText} from "./uiRichText";

describe("UiRichText in a scene", () => {
    test("spans are saved and loaded with their font, colours and link", () => {
        const spans = [{text: "see "}, {text: "code", font: "code", foreground: TextColor.RED, link: "guide"}, {text: "Title", font: "heading"}] as const;
        const {loaded, entities} = savedAndLoaded(engineRegistry(), world => {
            world.entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans, wrap: "none"})]);
        });
        const text = loaded.entityManager.getComponent<UiRichText>(entities[0], UiRichText)!;
        expect(text.wrap).toBe("none");
        expect(text.spans.map(({text, font, foreground, link}) => [text, font, foreground, link]))
            .toEqual([["see ", "prose", TextColor.DEFAULT, undefined], ["code", "code", TextColor.RED, "guide"], ["Title", "heading", TextColor.DEFAULT, undefined]]);
    });
});
