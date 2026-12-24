import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {Platform} from "@jsengine/engine/platform";
import {UI_INPUT_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UiText} from "@jsengine/engine/ui";
import type {EditorSessionExtras} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import {loadAppPanel} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppPanel} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppNetworkChatInput, EditorAppNetworkEmpty, EditorAppNetworkSessionLine, EditorAppNetworkSessions, EditorAppNetworkSharing} from "./networkComponents";
import {EditorAppNetworkSystem} from "./networkPanel";
import {EditorAppNetworkSharingSystem} from "./networkSharing";

const NETWORK_SCREEN_WIDTH = 120;
const NETWORK_SCREEN_HEIGHT = 30;
const NETWORK_SCHEMAS = [EditorAppNetworkSharing, EditorAppNetworkEmpty, EditorAppNetworkSessions, EditorAppNetworkSessionLine, EditorAppNetworkChatInput].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []}));
const NETWORK_PANEL = "network";

export class NetworkTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly session: FakeProjectWorldSession;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, extras: EditorSessionExtras) {
        super(new World({platform}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, EditorAppNetworkSystem, EditorAppNetworkSharingSystem]);
        this.named = loadAppPanel(this.world, {panelName: "networkPanel", schemas: NETWORK_SCHEMAS, screenWidth: NETWORK_SCREEN_WIDTH, screenHeight: NETWORK_SCREEN_HEIGHT});
        this.world.entityManager.addComponent(this.named.get("networkPanel")!, Object.assign(new EditorAppPanel(), {panel: NETWORK_PANEL, title: DOCK_PANEL_TITLES.network}));
        this.project = this.world.resources.getOrCreate(EditorAppProject);
        this.session = openFakeWorkspace(this.project, new FakeEditorWorld().client, new MemoryProjectTree(), extras);
    }

    public lineColors(): TextColor[] {
        const colors: TextColor[] = [];
        new EntityQuery(this.world, [EditorAppNetworkSessionLine, UiText]).stream({read: {text: UiText}}).forEach(({text}) => void colors.push(text.foreground));
        return colors;
    }

    public shown(name: string): boolean {
        return this.world.entityManager.isEnabled(this.named.get(name)!);
    }

    public emptyText(): string {
        return this.component(this.named.get("networkEmpty")!, UiText).text;
    }

    public lineTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [EditorAppNetworkSessionLine, UiText]).stream({read: {text: UiText}}).forEach(({text}) => void texts.push(text.text));
        return texts;
    }

    public entity(name: string): Entity {
        return this.named.get(name)!;
    }

    public panelTitle(): string {
        return this.component(this.named.get("networkPanel")!, EditorAppPanel).title;
    }
}
