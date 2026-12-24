import {describe, expect, test} from "../../src/engine/testing/harness";
import {PageSearch} from "../../docs/scripts/text/pageSearch";
import type {SearchEntry} from "../../docs/scripts/text/pageSearch";

function entry(title: string, heading: string, text: string): SearchEntry {
    return {address: title.toLowerCase(), title, heading, id: heading.toLowerCase(), text};
}

function namesFor(entries: readonly SearchEntry[], query: string): string[] {
    return new PageSearch(entries).resultsFor(query).map(({entry: found}) => found.heading === "" ? found.title : `${found.title}#${found.heading}`);
}

const ENTRIES: readonly SearchEntry[] = [
    entry("Sprites", "", "Pictures that physics moves."),
    entry("Sprites", "Physics bodies", "A picture with a body."),
    entry("Physics", "", "Bodies that fall."),
    entry("Physics", "Mass", "How heavy a PhysicsBody is, in kg."),
];

describe("page search", () => {
    test("ranks titles before headings before text", () => {
        expect(namesFor(ENTRIES, "physics")).toEqual(["Physics", "Sprites#Physics bodies", "Physics#Mass", "Sprites"]);
    });

    test("every word must match the start of a word, in any of title, heading and text", () => {
        expect(namesFor(ENTRIES, "PHYS heav")).toEqual(["Physics#Mass"]);
        expect(namesFor(ENTRIES, "hysics")).toEqual([]);
        expect(namesFor(ENTRIES, "physics unicorn")).toEqual([]);
        expect(namesFor(ENTRIES, "  - ")).toEqual([]);
    });

    test("the parts of a name in code match too", () => {
        expect(namesFor([entry("A", "", "Set LocalPosition2 and HTTPServer.")], "position")).toEqual(["A"]);
        expect(namesFor([entry("A", "", "Set LocalPosition2 and HTTPServer.")], "server localpos")).toEqual(["A"]);
    });

    test("the excerpt shows the words around the match, marked", () => {
        const text = `${"before ".repeat(30)}the PhysicsBody falls ${"after ".repeat(60)}`.trim();
        const [{excerpt}] = new PageSearch([entry("A", "", text)]).resultsFor("body fall");
        expect(excerpt.filter(piece => piece.matches).map(piece => piece.text)).toEqual(["Body", "falls"]);
        const shown = excerpt.map(piece => piece.text).join("");
        expect(shown.startsWith("…before ") && shown.endsWith(" after…") && shown.includes("the PhysicsBody falls after")).toBe(true);
        expect(shown.length).toBeLessThan(160);
    });

    test("a match in the title alone shows the beginning of the text", () => {
        const [{excerpt}] = new PageSearch([entry("Physics", "", "Bodies that fall.")]).resultsFor("physics");
        expect(excerpt).toEqual([{text: "Bodies that fall.", matches: false}]);
    });
});
