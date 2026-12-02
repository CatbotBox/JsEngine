import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {Platform} from "@jsengine/engine/platform";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UI_BUTTON_SYSTEMS, UI_DROPDOWN_SYSTEMS, UI_INPUT_SYSTEMS, UI_MODAL_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOOLTIP_SYSTEMS, UiDropdown, UiModal, UiText} from "@jsengine/engine/ui";
import {editorSessionOf} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";

const PROJECT = {name: "Fixture", startScene: null};
const PROJECT_WORLD_BACKEND = "pixels";
const NO_ENTRIES: readonly ProjectEntry[] = [];
const NO_FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const SCREEN_WIDTH = 120;
const SCREEN_HEIGHT = 60;
const INCLUDE_DISABLED = true;
const WITH_ENTITY = {includeEntity: true as const};
const ALSO_DISABLED = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function dialogWorld(platform: Platform, systems: readonly SystemCtor<System>[]): World {
    const world = new World({platform});
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MODAL_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS, ...systems]);
    const screen = world.entityManager.getComponent<ScreenSize>(world.entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
    screen.x = SCREEN_WIDTH;
    screen.y = SCREEN_HEIGHT;
    return world;
}

export class DialogTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly editorWorld = new FakeEditorWorld();
    public readonly session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);

    public constructor(platform: Platform, systems: readonly SystemCtor<System>[]) {
        super(dialogWorld(platform, systems));
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }

    public get modalCount(): number {
        return new EntityQuery(this.world, [UiModal]).entityCountIncludingDisabled();
    }

    public shownTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [UiText]).stream({read: {text: UiText}}, WITH_ENTITY).forEach(({text}) => texts.push(text.text));
        return texts;
    }

    public named(name: string): Entity {
        let found: Entity | undefined;
        new EntityQuery(this.world, [Parent]).stream({read: {parent: Parent}}, ALSO_DISABLED).forEach(({entity}) => {
            if (this.world.entityManager.nameOf(entity) === name) found = entity;
        });
        if (found === undefined) throw new Error(`no UI entity is named ${name}`);
        return found;
    }

    public async pickDropdownOption(dropdown: Entity, index: number): Promise<void> {
        await this.focus(dropdown);
        const current = this.component(dropdown, UiDropdown).selected;
        const key = index > current ? Key.Down : Key.Up;
        for (let step = 0; step < Math.abs(index - current); step++) await this.press(key);
    }

    public async openWorkspace(files: ProjectFileSystem = NO_FILES): Promise<EditorWorkspace> {
        this.session.editorSession = editorSessionOf({client: this.editorWorld.client, events: this.project.workspaceHost.events}, {files, project: PROJECT});
        this.project.session = this.session;
        this.project.worldChanged("started");
        await this.settle();
        const workspace = this.project.workspace;
        if (workspace === undefined) throw new Error("the dialog test world opened no workspace");
        return workspace;
    }

    public dispose(): void {
        this.project.dispose();
    }
}
