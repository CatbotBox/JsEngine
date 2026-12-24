import type {SearchEntry, SearchResult} from "../../../docs/scripts/text/pageSearch";
import {PageSearch} from "../../../docs/scripts/text/pageSearch";

type Theme = "light" | "dark";

const THEME_KEY = "jsengine-docs-theme";
const DARK_PREFERENCE = "(prefers-color-scheme: dark)";
const INDEX_FILE = "search.json";
const PAGE_SUFFIX = ".html";
const READING_LINE_PX = 120;
const COPIED_MESSAGE_MS = 1500;
const page = document.documentElement;
const rootPath = page.dataset.root ?? "";

function storedTheme(): string | null {
    try {
        return localStorage.getItem(THEME_KEY);
    } catch {
        return null;
    }
}

function storeTheme(theme: Theme): void {
    try {
        localStorage.setItem(THEME_KEY, theme);
    } catch {
        return;
    }
}

function shownTheme(): Theme {
    const chosen = page.dataset.theme;
    if (chosen === "light" || chosen === "dark") return chosen;
    return matchMedia(DARK_PREFERENCE).matches ? "dark" : "light";
}

function applyStoredTheme(): void {
    const stored = storedTheme();
    if (stored === "light" || stored === "dark") page.dataset.theme = stored;
}

function elementOf<Kind extends HTMLElement>(id: string): Kind {
    return document.getElementById(id) as Kind;
}

function startThemeButton(): void {
    const button = elementOf<HTMLButtonElement>("theme");
    const otherTheme = (): Theme => shownTheme() === "dark" ? "light" : "dark";
    const showLabel = () => {
        button.textContent = otherTheme() === "dark" ? "Dark" : "Light";
        button.setAttribute("aria-label", `Use ${otherTheme()} colours`);
    };
    button.addEventListener("click", () => {
        const theme = otherTheme();
        page.dataset.theme = theme;
        storeTheme(theme);
        showLabel();
    });
    matchMedia(DARK_PREFERENCE).addEventListener("change", showLabel);
    showLabel();
}

function startMenuButton(): void {
    const button = elementOf<HTMLButtonElement>("menu-button");
    const menu = elementOf("menu");
    const setOpen = (open: boolean) => {
        menu.classList.toggle("open", open);
        button.setAttribute("aria-expanded", String(open));
    };
    button.addEventListener("click", () => setOpen(!menu.classList.contains("open")));
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape" || !menu.classList.contains("open")) return;
        setOpen(false);
        button.focus();
    });
}

function startCopyButtons(): void {
    if (navigator.clipboard === undefined) return;
    for (const box of document.querySelectorAll<HTMLElement>(".code")) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Copy";
        button.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(box.querySelector("code")!.textContent ?? "");
                button.textContent = "Copied";
            } catch {
                button.textContent = "Not copied";
            }
            setTimeout(() => button.textContent = "Copy", COPIED_MESSAGE_MS);
        });
        box.prepend(button);
    }
}

function letKeysScrollWideBoxes(): void {
    for (const box of document.querySelectorAll<HTMLElement>(".code pre, .table")) {
        if (box.scrollWidth > box.clientWidth) box.tabIndex = 0;
    }
}

function startHeadingMarks(): void {
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".headings a")];
    const headings = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1)))!);
    if (links.length === 0) return;
    let marked: HTMLAnchorElement | undefined;
    let isWaiting = false;
    const mark = () => {
        isWaiting = false;
        const isAtEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= page.scrollHeight - 1;
        const passed = isAtEnd ? headings.length - 1 : headings.findLastIndex(heading => heading.getBoundingClientRect().top <= READING_LINE_PX);
        const current = links[passed];
        if (current === marked) return;
        marked?.removeAttribute("aria-current");
        current?.setAttribute("aria-current", "true");
        marked = current;
    };
    addEventListener("scroll", () => {
        if (isWaiting) return;
        isWaiting = true;
        requestAnimationFrame(mark);
    }, {passive: true});
    mark();
}

function resultItem({entry, excerpt}: SearchResult, index: number): HTMLElement {
    const item = document.createElement("li");
    item.id = `result-${index}`;
    item.setAttribute("role", "option");
    const link = document.createElement("a");
    link.href = rootPath + entry.address + PAGE_SUFFIX + (entry.id === "" ? "" : `#${encodeURIComponent(entry.id)}`);
    link.tabIndex = -1;
    const name = document.createElement("strong");
    name.textContent = entry.heading === "" ? entry.title : `${entry.title}: ${entry.heading}`;
    const text = document.createElement("span");
    for (const piece of excerpt) {
        const part = document.createElement(piece.matches ? "mark" : "span");
        part.textContent = piece.text;
        text.append(part);
    }
    link.append(name, text);
    item.append(link);
    return item;
}

class SearchBox {
    private readonly _input = elementOf<HTMLInputElement>("search");
    private readonly _list = elementOf("results");
    private readonly _status = elementOf("search-status");
    private _search: Promise<PageSearch> | undefined;
    private _items: readonly HTMLElement[] = [];
    private _chosen = 0;

    public start(): void {
        this._input.addEventListener("input", () => void this.showResults());
        this._input.addEventListener("focus", () => void this.showResults());
        this._input.addEventListener("keydown", event => this.pressKey(event));
        this._list.addEventListener("click", () => this.close());
        document.addEventListener("keydown", event => {
            const isTyping = event.target instanceof HTMLElement && event.target.matches("input, textarea, select");
            if (event.key !== "/" || isTyping || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            this._input.focus();
            this._input.select();
        });
        const box = elementOf("search-box");
        document.addEventListener("pointerdown", event => {
            if (!box.contains(event.target as Node)) this.close();
        });
        box.addEventListener("focusout", event => {
            if (event.relatedTarget !== null && !box.contains(event.relatedTarget as Node)) this.close();
        });
    }

    private pressKey(event: KeyboardEvent): void {
        if (event.isComposing) return;
        if (event.key === "Escape") {
            this.close();
            this._input.blur();
        } else if (event.key === "Enter") {
            this._items[this._chosen]?.querySelector("a")!.click();
        } else if (event.key === "ArrowDown") {
            this.choose(this._chosen + 1);
        } else if (event.key === "ArrowUp") {
            this.choose(this._chosen - 1);
        } else {
            return;
        }
        event.preventDefault();
    }

    private async showResults(): Promise<void> {
        const query = this._input.value;
        if (query.trim() === "") return this.close();
        let results: readonly SearchResult[];
        try {
            results = (await this.loadedSearch()).resultsFor(query);
        } catch {
            this._search = undefined;
            this.show([], "The search needs its index, which could not be loaded.");
            return;
        }
        if (query !== this._input.value || document.activeElement !== this._input) return;
        const count = `${results.length} ${results.length === 1 ? "result" : "results"}`;
        this.show(results.map(resultItem), results.length === 0 ? "Nothing found." : count);
    }

    private loadedSearch(): Promise<PageSearch> {
        this._search ??= fetch(rootPath + INDEX_FILE).then(async response => {
            if (!response.ok) throw new Error(response.statusText);
            return new PageSearch(await response.json() as readonly SearchEntry[]);
        });
        return this._search;
    }

    private show(items: readonly HTMLElement[], status: string): void {
        this._items = items;
        this._list.replaceChildren(...items);
        this._list.hidden = items.length === 0;
        this._status.textContent = status;
        this._status.classList.toggle("unseen", items.length > 0);
        this._input.setAttribute("aria-expanded", String(items.length > 0));
        this._list.scrollTop = 0;
        this.choose(0);
    }

    private choose(index: number): void {
        this._items[this._chosen]?.removeAttribute("aria-selected");
        this._chosen = this._items.length === 0 ? 0 : (index + this._items.length) % this._items.length;
        const item = this._items[this._chosen];
        if (item === undefined) {
            this._input.removeAttribute("aria-activedescendant");
            return;
        }
        item.setAttribute("aria-selected", "true");
        item.scrollIntoView({block: "nearest"});
        this._input.setAttribute("aria-activedescendant", item.id);
    }

    private close(): void {
        this.show([], "");
    }
}

function startPage(): void {
    for (const element of document.querySelectorAll<HTMLElement>("[data-needs-script]")) element.hidden = false;
    startThemeButton();
    startMenuButton();
    startCopyButtons();
    letKeysScrollWideBoxes();
    startHeadingMarks();
    new SearchBox().start();
}

page.classList.add("scripted");
applyStoredTheme();
document.addEventListener("DOMContentLoaded", startPage);
