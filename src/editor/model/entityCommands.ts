import type {Entity} from "../../engine/core";
import type {Command} from "./commandRegistry";
import {ENTITY_TEMPLATE_NAMES} from "./entityTemplates";
import type {EntityTemplate} from "./entityTemplates";
import {CREATE_TILE_MAP_LABEL} from "./tileMapCreation";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface EntityCommands {
    readonly createEmpty: Command<void>;
    readonly createEmptyChild: Command<Entity | undefined>;
    readonly createCamera: Command<void>;
    readonly createSprite: Command<void>;
    readonly createTileMap: Command<void>;
    readonly createText: Command<void>;
    readonly createMesh: Command<void>;
    readonly createDirectionalLight: Command<void>;
    readonly createPointLight: Command<void>;
    readonly createAmbientLight: Command<void>;
}

export const ENTITY_CATEGORY = "Entity";

const NO_PARENT_REASON = "Select the parent entity first";
const ROOT_PARENT = null;

export function registerEntityCommands(scope: WorkspaceCommandScope): EntityCommands {
    const template = (id: string, kind: EntityTemplate): Command<void> => scope.action(id, ENTITY_CATEGORY, `Create ${ENTITY_TEMPLATE_NAMES[kind]}`, workspace => void workspace.createFromTemplate(kind), {
        disabledReason: scope.writing(workspace => workspace.templateProblem(kind)),
    });
    return {
        createEmpty: scope.writingAction("entity.createEmpty", ENTITY_CATEGORY, "Create Empty", workspace => void workspace.createEmpty(ROOT_PARENT)),
        createEmptyChild: scope.registry.addTargeted<Entity | undefined>({
            id: "entity.createEmptyChild", category: ENTITY_CATEGORY, label: "Create Empty Child", target: () => scope.primary(),
            disabledReason: parent => scope.writingProblem() ?? (parent === undefined ? NO_PARENT_REASON : undefined),
            run: parent => {
                if (parent !== undefined) void scope.workspace().createEmpty(parent);
            },
        }),
        createCamera: template("entity.createCamera", "camera"),
        createSprite: template("entity.createSprite", "sprite"),
        createTileMap: scope.writingAction("entity.createTileMap", ENTITY_CATEGORY, CREATE_TILE_MAP_LABEL, workspace => void workspace.createTileMap()),
        createText: template("entity.createText", "text"),
        createMesh: template("entity.createMesh", "mesh"),
        createDirectionalLight: template("entity.createDirectionalLight", "directionalLight"),
        createPointLight: template("entity.createPointLight", "pointLight"),
        createAmbientLight: template("entity.createAmbientLight", "ambientLight"),
    };
}
