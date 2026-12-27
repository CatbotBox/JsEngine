import {describe, expect, test} from "../../engine/testing/harness";
import {shippedPages} from "../testing/shippedPages";
import {withHomeScreenHead} from "./homeScreenPage";
import {withAutostartHead} from "./projectPage";

const HEAD_LINES = [
    `<link rel="manifest" href="app.webmanifest">`,
    `<link rel="apple-touch-icon" href="app-icons/apple-touch-180.png">`,
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`,
    `<meta name="apple-mobile-web-app-title" content="Rock">`,
];
const COVERING_VIEWPORT = `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`;
const VIEWPORT_TAGS = /<meta[^>]*viewport[^>]*>/g;

function viewportTagsOf(head: string): string[] {
    return withHomeScreenHead(`<head>${head}</head>`, "page", "Rock").match(VIEWPORT_TAGS) ?? [];
}

describe("the home screen lines of a page", () => {
    test("are in the head of the generated page and of every hand-written demo page, once each", () => {
        const pages = shippedPages();
        expect(pages.map(({name}) => name).sort()).toEqual(["2d", "3d", "generated", "swarm"]);
        for (const {name, html} of pages) {
            const page = withHomeScreenHead(withAutostartHead(html, name), name, "Rock");
            const head = page.slice(0, page.indexOf("</head>"));
            expect(HEAD_LINES.map(line => head.split(line).length - 1)).toEqual(HEAD_LINES.map(() => 1));
            expect(page.match(VIEWPORT_TAGS)).toEqual([COVERING_VIEWPORT]);
            expect(page.includes("{{")).toBe(false);
        }
    });

    test("escape the project's name", () => {
        const page = withHomeScreenHead("<head></head>", "page", `Rock & "Roll" $& <3`);
        expect(page.includes(`<meta name="apple-mobile-web-app-title" content="Rock &amp; &quot;Roll&quot; $&amp; &lt;3">`)).toBe(true);
    });

    test("a page without a head is an error that names the page", () => {
        expect(() => withHomeScreenHead("<body></body>", "demo/rock/web/index.html", "Rock")).toThrow("demo/rock/web/index.html has no </head>");
    });
});

describe("the viewport of an installable page", () => {
    test("covers the whole screen and keeps the settings the page has", () => {
        expect(viewportTagsOf(`<meta name="viewport" content="width=device-width, initial-scale=1">`)).toEqual([COVERING_VIEWPORT]);
        expect(viewportTagsOf(`<META content='width=400' name='viewport'/>`)).toEqual([`<meta name="viewport" content="width=400, viewport-fit=cover">`]);
        expect(viewportTagsOf(`<meta name=viewport content=width=device-width>`)).toEqual([`<meta name="viewport" content="width=device-width, viewport-fit=cover">`]);
    });

    test("stays as it is when the page chose a viewport-fit", () => {
        const chosen = `<meta name="viewport" content="width=device-width, viewport-fit=contain">`;
        expect(viewportTagsOf(chosen)).toEqual([chosen]);
    });

    test("is added when the page has none or an empty one", () => {
        expect(viewportTagsOf("<title>Rock</title>")).toEqual([COVERING_VIEWPORT]);
        expect(viewportTagsOf(`<meta name="viewport" content="">`)).toEqual([COVERING_VIEWPORT]);
    });
});
