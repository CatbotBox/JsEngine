import {showCommandMenu} from "./commandMenus";
import {createButton, createElement} from "./dom";
import type {EditorCommands} from "../model/editorCommandSet";
import {sceneTabMenu} from "../model/editorMenus";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {PREFAB_MODE_TEXT, prefabBreadcrumbOf, sceneTabStripOf} from "../model/sceneTabStrip";
import type {SceneTabStripItem} from "../model/sceneTabStrip";
import {SCENE_TAB_CLOSE_HOOK, SCENE_TAB_HOOK} from "../project/editorUiHooks";

const CLOSE_TEXT = "×";
const ACTIVE_CLASS = "active";
const PREFAB_CLASS = "prefab";
const UNAVAILABLE_CLASS = "unavailable";
const CRUMB_SEPARATOR = "›";
const MIDDLE_BUTTON = 1;

export class SceneTabsView {
    private renderedKey: string | undefined;

    public constructor(
        private readonly strip: HTMLElement,
        private readonly breadcrumb: HTMLElement,
        private readonly workspace: EditorWorkspace,
        private readonly commands: EditorCommands,
    ) {
        workspace.on("document", () => this.render());
        workspace.on("state", () => this.render());
        this.render();
    }

    private render(): void {
        const shown = sceneTabStripOf(this.workspace);
        if (shown.key === this.renderedKey) return;
        this.renderedKey = shown.key;
        this.strip.replaceChildren(...shown.items.map(item => this.tabElement(item, shown.closable)));
        this.renderBreadcrumb();
    }

    private tabElement(item: SceneTabStripItem, closable: boolean): HTMLElement {
        const document = this.strip.ownerDocument;
        const tab = item.tab;
        const element = createElement(document, "div", "scene-tab");
        element.setAttribute("role", "tab");
        element.setAttribute(SCENE_TAB_HOOK, String(tab.key));
        element.setAttribute("aria-selected", String(item.active));
        element.classList.toggle(ACTIVE_CLASS, item.active);
        element.classList.toggle(PREFAB_CLASS, item.prefab);
        element.classList.toggle(UNAVAILABLE_CLASS, item.unavailable);
        element.title = item.title;
        element.append(createElement(document, "span", "scene-tab-label", item.label));
        if (closable) {
            const close = createButton(document, {
                className: "scene-tab-close",
                text: CLOSE_TEXT,
                title: item.closeTitle,
                onClick: event => {
                    event.stopPropagation();
                    this.commands.scene.closeTab.runWith(tab);
                },
            });
            close.setAttribute(SCENE_TAB_CLOSE_HOOK, "");
            element.append(close);
        }
        element.addEventListener("click", () => void this.workspace.scenes.activate(tab));
        element.addEventListener("auxclick", event => {
            if (event.button !== MIDDLE_BUTTON || !closable) return;
            event.preventDefault();
            this.commands.scene.closeTab.runWith(tab);
        });
        element.addEventListener("contextmenu", event => {
            event.preventDefault();
            showCommandMenu(element.ownerDocument, event.clientX, event.clientY, sceneTabMenu(this.commands, tab, item.active));
        });
        return element;
    }

    private renderBreadcrumb(): void {
        const document = this.breadcrumb.ownerDocument;
        const crumbs = prefabBreadcrumbOf(this.workspace);
        this.breadcrumb.hidden = crumbs.length === 0;
        if (this.breadcrumb.hidden) {
            this.breadcrumb.replaceChildren();
            return;
        }
        const parts: HTMLElement[] = [createElement(document, "span", "breadcrumb-mode", PREFAB_MODE_TEXT)];
        crumbs.forEach((crumb, index) => {
            if (index > 0) parts.push(createElement(document, "span", "crumb-separator", CRUMB_SEPARATOR));
            parts.push(crumb.current
                ? createElement(document, "span", "crumb current", crumb.label)
                : createButton(document, {className: "crumb", text: crumb.label, title: crumb.title, onClick: () => void this.workspace.scenes.activate(crumb.tab)}));
        });
        this.breadcrumb.replaceChildren(...parts);
    }
}
