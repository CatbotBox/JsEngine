import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {encodePng} from "../../../src/engine/assets/image/png";
import {PROJECT_MANIFEST_FILE} from "../../../src/engine/project/projectManifest";
import {deflateStored} from "../../../src/engine/testing/storedDeflate";
import {MENU_FILE} from "../docsMenu";

const FIXTURE_PREFIX = join(tmpdir(), "jsengine-docs-");
const RGBA_CHANNELS = 4;
export const PICTURE_WIDTH_PX = 4;
export const PICTURE_HEIGHT_PX = 3;

export type FixtureFiles = Readonly<Record<string, string | Uint8Array>>;

export interface FixturePage {
    readonly address: string;
    readonly title: string;
    readonly text: {readonly path: string} | null;
}

export interface FixtureSection {
    readonly title: string;
    readonly pages: readonly FixturePage[];
}

export interface DocsFixture {
    readonly docsFolder: string;
    readonly outputFolder: string;
    write(files: FixtureFiles): void;
}

export function shownFixturePage(address: string, title: string): FixturePage {
    return {address, title, text: {path: `${address}.md`}};
}

export function menuText(sections: readonly FixtureSection[]): string {
    return JSON.stringify({format: "jsengine-asset", version: 1, type: "DocsMenu", fields: {sections}});
}

export function fixturePicture(): Uint8Array {
    return encodePng(PICTURE_WIDTH_PX, PICTURE_HEIGHT_PX, new Uint8Array(PICTURE_WIDTH_PX * PICTURE_HEIGHT_PX * RGBA_CHANNELS), deflateStored);
}

export const COUNTER_SCRIPT = `import {Component, System} from "@jsengine/engine/core";

const STEP = 2;

export class Counter extends Component {
    public count = 1;
    public readonly fixed = 3;
    private _hidden = 0;
}

export class CountingSystem extends System {
    onUpdate(): void {
        if (STEP > 1) {
            this.count();
        }
    }

    private count(): void {
    }
}
`;

const DEFAULT_FILES: FixtureFiles = {
    [`docs/${MENU_FILE}`]: menuText([
        {title: "Start", pages: [shownFixturePage("start/one", "Page one"), {address: "start/later", title: "Written later", text: null}]},
        {title: "Empty", pages: [{address: "empty/later", title: "Also later", text: null}]},
        {title: "Guides", pages: [shownFixturePage("guides/two", "Page <two>")]},
    ]),
    "docs/README.md": "# Documentation\n\n- [Page one](start/one.md): first\n- [Page two](guides/two.md): second\n",
    "docs/start/one.md": "# One\n\nThe first page. See [two](../guides/two.md#deep-part).\n\n## A part\n\nText.\n",
    "docs/guides/two.md": "# Two\n\nThe second page.\n\n## Deep part\n\nMore.\n\n### Deeper\n\n#### Deepest\n",
    [`docs/examples/counter/${PROJECT_MANIFEST_FILE}`]: "{}",
    "docs/examples/counter/scripts/counter.ts": COUNTER_SCRIPT,
    "docs/examples/counter/scenes/main.scene.json": JSON.stringify({entities: [{name: "a"}, {name: "b", components: {"a/b": {x: 1}}}]}),
    "docs/start/counter.png": fixturePicture(),
    "README.md": "# Repository\n",
};

export interface KeptDocsFixture extends DocsFixture {
    remove(): void;
}

export function writeDocs(files: FixtureFiles): KeptDocsFixture {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    const write = (written: FixtureFiles) => {
        for (const [path, contents] of Object.entries(written)) {
            const full = join(folder, path);
            mkdirSync(dirname(full), {recursive: true});
            writeFileSync(full, contents);
        }
    };
    const remove = (): void => rmSync(folder, {recursive: true, force: true});
    try {
        write({...DEFAULT_FILES, ...files});
    } catch (error) {
        remove();
        throw error;
    }
    return {docsFolder: join(folder, "docs"), outputFolder: join(folder, "site"), write, remove};
}

export function withDocs(files: FixtureFiles, use: (fixture: DocsFixture) => void): void {
    const fixture = writeDocs(files);
    try {
        use(fixture);
    } finally {
        fixture.remove();
    }
}
