import {existsSync, readdirSync, readFileSync} from "fs";
import {dirname, join, relative, sep} from "path";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {buildDocsSite, SEARCH_FILE, SITE_FILES_FILE} from "./buildSite";
import {MENU_FILE} from "./docsMenu";
import {SCRIPT_FILE, STYLE_FILE} from "./siteHtml";
import {menuText, PICTURE_HEIGHT_PX, PICTURE_WIDTH_PX, shownFixturePage, withDocs} from "./testing/docsFixture";
import type {FixtureFiles} from "./testing/docsFixture";
import type {SearchEntry} from "../../docs/scripts/text/pageSearch";

const SECRET_WORD = "marmalade";
const STRAY_WORD = "periwinkle";
const ADDRESS_ATTRIBUTE = /(?:href|src)="([^"]*)"/g;
const EMBEDDED_PICTURE = "data:image/";
const TWIN_FOLDER = "play/";
const FONT_FILES = readdirSync(join(__dirname, "..", "..", "docs", "assets", "fonts")).map(font => `fonts/${font}`);

function filesUnder(folder: string): string[] {
    return readdirSync(folder, {withFileTypes: true, recursive: true})
        .filter(entry => entry.isFile())
        .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
        .sort();
}

function builtPages(files: FixtureFiles, use: (pageHtml: (file: string) => string, outputFolder: string) => void): void {
    withDocs(files, ({docsFolder, outputFolder}) => {
        buildDocsSite({docsFolder, outputFolder});
        use(file => readFileSync(join(outputFolder, file), "utf8"), outputFolder);
    });
}

function brokenAddresses(outputFolder: string): string[] {
    const pages = filesUnder(outputFolder).filter(file => file.endsWith(".html"));
    return pages.flatMap(page => {
        const html = readFileSync(join(outputFolder, page), "utf8");
        return [...html.matchAll(ADDRESS_ATTRIBUTE)].map(match => match[1]).filter(address => {
            if (address.startsWith("https://") || address.startsWith(EMBEDDED_PICTURE) || address.includes(TWIN_FOLDER)) return false;
            const [path, anchor] = address.split("#");
            const target = path === "" ? join(outputFolder, page) : join(outputFolder, dirname(page), path);
            if (path.startsWith("/") || !existsSync(target)) return true;
            return anchor !== undefined && !readFileSync(target, "utf8").includes(`id="${decodeURIComponent(anchor)}"`);
        }).map(address => `${page}: ${address}`);
    });
}

describe("docs site", () => {
    test("is one file per shown page with the index, style, script, search index and pictures", () => {
        withDocs({"docs/start/one.md": "# One\n\n![A counter](counter.png)"}, ({docsFolder, outputFolder}) => {
            const {files} = buildDocsSite({docsFolder, outputFolder});
            expect(files).toEqual([...FONT_FILES, "guides/two.html", "index.html", SEARCH_FILE, STYLE_FILE, SCRIPT_FILE, "start/counter.png", "start/one.html"].sort());
            expect(filesUnder(outputFolder)).toEqual([...files, SITE_FILES_FILE].sort());
            expect(readFileSync(join(outputFolder, "start", "one.html"), "utf8").includes(`<img src="../start/counter.png" alt="A counter" width="${PICTURE_WIDTH_PX}" height="${PICTURE_HEIGHT_PX}">`)).toBe(true);
        });
    });

    test("nothing of a private or unlisted file, nor of a page for later, reaches it", () => {
        withDocs({
            "docs/plans/secret.md": `# Secret\n\n${SECRET_WORD}`,
            "docs/start/stray.md": `# Stray\n\n${STRAY_WORD}`,
            "docs/start/later.md": `# Later\n\n${STRAY_WORD}`,
        }, ({docsFolder, outputFolder}) => {
            buildDocsSite({docsFolder, outputFolder});
            const files = filesUnder(outputFolder);
            expect(files.length).toBeGreaterThan(0);
            const forbidden = [SECRET_WORD, STRAY_WORD, "secret", "stray", "plans", "later", "Also later"];
            const found = files.flatMap(file => {
                const text = `${file}\n${readFileSync(join(outputFolder, file), "utf8")}`;
                return forbidden.filter(word => text.includes(word)).map(word => `${file}: ${word}`);
            });
            expect(found).toEqual([]);
        });
    });

    test("a page that is no longer shown disappears with the next build, and other files stay", () => {
        withDocs({}, ({docsFolder, outputFolder, write}) => {
            buildDocsSite({docsFolder, outputFolder});
            write({
                "site/play/index.html": "game",
                "docs/README.md": "# Documentation",
                "docs/start/one.md": "# One",
                [`docs/${MENU_FILE}`]: menuText([{title: "Start", pages: [shownFixturePage("start/one", "Page one")]}]),
            });
            buildDocsSite({docsFolder, outputFolder});
            expect(filesUnder(outputFolder)).toEqual([...FONT_FILES, "index.html", "play/index.html", SEARCH_FILE, SITE_FILES_FILE, STYLE_FILE, SCRIPT_FILE, "start/one.html"].sort());
        });
    });

    test("every address inside it is relative and leads to a file and heading of it", () => {
        const page = "# One\n\n[a](../guides/two.md#deep-part) [b](#größe--more) [c](../README.md)\n\n## Größe & more\n\n![A](counter.png)";
        builtPages({"docs/start/one.md": page}, (_, outputFolder) => expect(brokenAddresses(outputFolder)).toEqual([]));
    });

    test("pages carry their text, menu, headings, neighbours and the way to the interactive version", () => {
        builtPages({}, pageHtml => {
            const one = pageHtml("start/one.html"), two = pageHtml("guides/two.html"), index = pageHtml("index.html");
            expect(one.includes("<title>Page one - JsEngine documentation</title>")).toBe(true);
            expect(one.includes("<p>The first page. See <a href=\"../guides/two.html#deep-part\">two</a>.</p>")).toBe(true);
            expect(one.includes("<li><a href=\"../start/one.html\" aria-current=\"page\">Page one</a></li>")).toBe(true);
            expect(one.includes("<li><a href=\"../guides/two.html\">Page &lt;two&gt;</a></li>")).toBe(true);
            expect(one.includes("<a href=\"../play/?page=start/one\">Open the interactive version</a>")).toBe(true);
            expect(one.includes("<a class=\"next\" rel=\"next\" href=\"../guides/two.html\"><span>Next</span>Page &lt;two&gt;</a>")).toBe(true);
            expect(one.includes("rel=\"prev\"")).toBe(false);
            expect(two.includes("rel=\"prev\"")).toBe(true);
            expect(two.includes("<li class=\"deeper\"><a href=\"#deeper\">Deeper</a></li>")).toBe(true);
            expect(two.includes("<a href=\"#deepest\">")).toBe(false);
            expect(index.includes("<a href=\"play/\">Open the interactive version</a>")).toBe(true);
            expect(index.includes("aria-current")).toBe(false);
        });
    });

    test("every kind of block becomes its element, with markup in the text escaped", () => {
        const page = [
            "# One", "", "**b**<!-- hidden words --> *i* `a<b>` [`x` *y*](https://example.com/?a=1&b=2) [s](../examples/counter/scripts/counter.ts#L3) [f](../examples)", "",
            "- a", "- b<!-- hidden words -->", "  - c", "", "1. d", "", "   e", "", "| h |", "|---|", "| c |", "", "> q", "", "---", "",
            "```ts", "const a = \"<\"; // c", "```", "", "<!-- hidden words -->",
        ].join("\n");
        builtPages({"docs/start/one.md": page}, pageHtml => {
            const html = pageHtml("start/one.html");
            const expected = [
                "<strong>b</strong> <em>i</em> <code>a&lt;b&gt;</code> <a href=\"https://example.com/?a=1&amp;b=2\"><code>x</code> <em>y</em></a>",
                "/blob/HEAD/docs/examples/counter/scripts/counter.ts#L3\">s</a>",
                "/tree/HEAD/docs/examples\">f</a>",
                "<ul>\n<li>a</li>\n<li>b\n<ul>\n<li>c</li>\n</ul></li>\n</ul>",
                "<ol>\n<li><p>d</p>\n<p>e</p></li>\n</ol>",
                "<thead><tr><th scope=\"col\">h</th></tr></thead>\n<tbody>\n<tr><td>c</td></tr>\n</tbody>",
                "<blockquote>\n<p>q</p>\n</blockquote>",
                "<hr>",
                "<span class=\"keyword\">const</span> a = <span class=\"string\">&quot;&lt;&quot;</span>; <span class=\"comment\">// c</span>",
            ];
            expect(expected.filter(part => !html.includes(part))).toEqual([]);
            expect(html.includes("hidden words")).toBe(false);
        });
    });

    test("the style finds its fonts in the site", () => {
        builtPages({}, (pageHtml, outputFolder) => {
            const fonts = [...pageHtml(STYLE_FILE).matchAll(/url\("([^"]+)"\)/g)].map(([, address]) => address);
            expect([fonts.length, fonts.filter(font => !existsSync(join(outputFolder, font)))]).toEqual([3, []]);
        });
    });

    test("live values and press words are plain text", () => {
        const page = "# One\n\n<!-- example: examples/counter -->\n![A counter](counter.png)\n\nIt is `1`<!-- live: Counter.count --> or 1<!-- live: Counter.count -->, `a` **b**.";
        builtPages({"docs/start/one.md": page}, pageHtml => {
            expect(pageHtml("start/one.html").includes("<p>It is 1 or 1, <code>a</code> <strong>b</strong>.</p>")).toBe(true);
        });
    });

    test("the picture of an example leads to its heading in the interactive version", () => {
        const example = "<!-- example: examples/counter Counter.count -->\n![A counter](counter.png)";
        builtPages({"docs/start/one.md": `# One\n\n${example}\n\n## A part\n\n${example}`}, pageHtml => {
            const html = pageHtml("start/one.html");
            expect(html.includes("<figure><a href=\"../play/?page=start/one&amp;heading=a-part\"><img src=\"../start/counter.png\"")).toBe(true);
            expect(html.includes("<figure><a href=\"../play/?page=start/one\"><img src=\"../start/counter.png\"")).toBe(true);
            expect(html.includes("<span>Play with this example</span></a></figure>")).toBe(true);
        });
    });

    test("the search index has an entry per section of the shown pages", () => {
        builtPages({"docs/start/one.md": "# One\n\nIntro\ntext.\n\n## Part `x`\n\n- a **b**\n\n```ts\nlet c;\n```\n\n<!-- no -->"}, pageHtml => {
            const entries = JSON.parse(pageHtml(SEARCH_FILE)) as readonly SearchEntry[];
            expect(entries.filter(entry => entry.address === "start/one")).toEqual([
                {address: "start/one", title: "Page one", heading: "", id: "", text: "Intro text."},
                {address: "start/one", title: "Page one", heading: "Part x", id: "part-x", text: "a b let c;"},
            ]);
            expect([...new Set(entries.map(entry => entry.address))]).toEqual(["start/one", "guides/two"]);
        });
    });

    test("the script is valid JavaScript without imports", () => {
        builtPages({}, pageHtml => {
            const script = pageHtml(SCRIPT_FILE);
            expect(() => new Function(script)).not.toThrow();
            expect(/^\s*(?:import|export)\b/m.test(script)).toBe(false);
        });
    });

    test("problems stop the build before anything is written, and the interactive version keeps its folder", () => {
        withDocs({"docs/start/one.md": "# One\n\n[a](stray.md)"}, ({docsFolder, outputFolder}) => {
            expect(() => buildDocsSite({docsFolder, outputFolder})).toThrow("start/one.md: stray.md is not a page that is shown");
            expect(existsSync(outputFolder)).toBe(false);
        });
        withDocs({}, ({docsFolder, outputFolder}) => {
            expect(() => buildDocsSite({docsFolder, outputFolder, interactiveFolderName: "start"})).toThrow("start/one.html would be written into the folder of the interactive version");
        });
    });

    test("the documentation itself builds with every address leading somewhere", () => {
        withDocs({}, ({outputFolder}) => {
            buildDocsSite({outputFolder});
            expect(brokenAddresses(outputFolder)).toEqual([]);
        });
    });
});
