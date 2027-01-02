import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {UiEvents, UiTabs} from "@jsengine/engine/ui";
import {documentTabsOf, NO_DOCUMENT_TABS} from "./documentTabStrip";
import type {DocumentTabs, TabbedDocuments} from "./documentTabStrip";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {widgetOf} from "./inspectorDrawer";

const STRIP_COMPONENTS = {write: {tabs: UiTabs}};
const CLOSABLE = true;

export interface ShownDocuments {
    readonly documents: TabbedDocuments | undefined;

    show(path: string): void;

    close(path: string): Promise<void>;
}

export abstract class EditorAppDocumentTabsSystem extends EditorAppSystem {
    private readonly _strips = this.createEntityQuery([this.strip(), UiTabs]);
    private _shown: DocumentTabs = NO_DOCUMENT_TABS;
    private _shownKey: string | undefined;

    protected abstract strip(): ComponentCtor<Component>;

    protected abstract shownDocuments(project: EditorAppProject): ShownDocuments;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._strips);
    }

    onUpdate(): void {
        const shownDocuments = this.shownDocuments(this.world.resources.getOrCreate(EditorAppProject));
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.handle(events, shownDocuments);
        const {documents} = shownDocuments, shown = documents === undefined ? NO_DOCUMENT_TABS : documentTabsOf(documents);
        if (shown.key === this._shownKey) return;
        this._shownKey = shown.key;
        this._shown = shown;
        this._strips.stream(STRIP_COMPONENTS).consume(({tabs}) => {
            tabs.titles = [...shown.titles];
            tabs.active = shown.active;
            tabs.closable = CLOSABLE;
        });
    }

    private isStrip(entity: Entity): boolean {
        return this.entityManager.exists(entity) && this.entityManager.hasComponent(entity, this.strip());
    }

    private handle(events: UiEvents, documents: ShownDocuments): void {
        const resync = (): void => {
            this._shownKey = undefined;
        };
        for (const change of events.of("change")) {
            const index = this.isStrip(change.target) ? widgetOf(this.world, change.target, UiTabs)?.active : undefined;
            const path = index === undefined ? undefined : this._shown.paths[index];
            if (path !== undefined) documents.show(path);
            if (index !== undefined) resync();
        }
        for (const close of events.of("close")) {
            const path = this.isStrip(close.target) ? this._shown.paths[close.index] : undefined;
            if (path !== undefined) documents.close(path).then(resync, resync);
        }
    }
}
