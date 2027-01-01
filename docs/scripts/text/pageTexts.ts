import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {parseMarkdown} from "@jsengine/engine/markdown";
import type {MarkdownBlock} from "@jsengine/engine/markdown";
import {AssetFiles} from "@jsengine/engine/project";
import {DocsMenu} from "../../generated/resources";
import type {DocsPage} from "../../generated/resources";

export interface ReaderPage {
    readonly address: string;
    readonly title: string;
    readonly blocks: readonly MarkdownBlock[];
}

export interface PageFailure {
    readonly problem: string;
}

type PageState = "loading" | ReaderPage | PageFailure;

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function isPageFailure(state: ReaderPage | PageFailure): state is PageFailure {
    return "problem" in state;
}

export class PageTexts extends Resource {
    private readonly _states = new Map<string, PageState>();

    public constructor(public readonly pages: readonly DocsPage[], private readonly fetchFiles: (paths: readonly string[]) => Promise<void> | undefined) {
        super();
    }

    public isKnown(address: string): boolean {
        return this.pages.some(page => page.address === address);
    }

    public titleOf(address: string): string {
        return this.pages.find(page => page.address === address)?.title ?? "";
    }

    public neighbourOf(address: string, steps: number): DocsPage | undefined {
        const index = this.pages.findIndex(page => page.address === address);
        return index < 0 ? undefined : this.pages[index + steps];
    }

    public pageOrPending(address: string): ReaderPage | PageFailure | undefined {
        const state = this._states.get(address) ?? this.load(address);
        return state === "loading" ? undefined : state;
    }

    public forgetFailure(address: string): void {
        const state = this._states.get(address);
        if (state !== undefined && state !== "loading" && isPageFailure(state)) this._states.delete(address);
    }

    private load(address: string): PageState {
        const page = this.pages.find(known => known.address === address);
        const file = page?.text;
        if (page === undefined || file === undefined) return {problem: `There is no page "${address}".`};
        const fetching = this.fetchFiles([file.sourcePath]);
        if (fetching === undefined) return this.settle(page);
        this._states.set(address, "loading");
        fetching.then(() => this.settle(page), error => this._states.set(address, {problem: errorText(error)}));
        return "loading";
    }

    private settle(page: DocsPage): ReaderPage | PageFailure {
        const state = this.read(page);
        this._states.set(page.address, state);
        return state;
    }

    private read({address, title, text}: DocsPage): ReaderPage | PageFailure {
        try {
            return {address, title, blocks: parseMarkdown(text!.text)};
        } catch (error) {
            return {problem: errorText(error)};
        }
    }
}

export function pageTextsOf(world: World): PageTexts {
    const {resources} = world;
    const known = resources.tryGet(PageTexts);
    if (known !== undefined) return known;
    const shown = resources.get(DocsMenu).sections.flatMap(section => section.pages).filter(page => page.text !== undefined);
    return resources.insert(new PageTexts(shown, paths => resources.tryGet(AssetFiles)?.files.ensureLoaded(paths)));
}
