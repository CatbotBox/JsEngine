import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GamepadButton, lastInputDeviceOf, TouchControls, TouchControlsButton} from "@jsengine/engine/input";
import {InteractionSpot, Interactor} from "@jsengine/engine/interaction";
import {GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {writeUiText} from "@jsengine/engine/ui";
import {ScreensConfig, UnderworksConfig} from "../../generated/resources";
import {LandTiles} from "../land/landTiles";
import {ALONG} from "../diggers/clearingSystem";
import {GroundTool} from "../diggers/diggerComponents";
import {Gathered, NO_JOB, Worker} from "../jobs/jobComponents";
import {ownWorkerIn} from "../jobs/look/ownWorker";
import {builderWordsOf} from "../pipes/builderWords";
import type {BuilderWords} from "../pipes/builderWords";
import {PipeWork} from "../pipes/pipeComponents";
import {GatheredCount, GatheredPart} from "./screenComponents";
import {NO_WORDS, useWordsFor} from "./useWords";
import type {UseWords} from "./useWords";

const SCREENS_CONFIG_FILE = "assets/screens.asset.json";
const HUD_PREFAB_FIELD = "ScreensConfig.hudPrefab";
const HUD_PIECE = "underworks.workHud";
const PROMPT_PREFAB_FIELD = "ScreensConfig.usePromptPrefab";
const PROMPT_PIECE = "underworks.usePrompt";
const COUNT_ROWS = {read: {count: GatheredCount}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_YET = new Gathered();
const SHAPE_BUTTON = GamepadButton.East;
const NOT_FOUND = -1;
const ONE_BUTTON = 1;

function countOf({scrap, pipePieces}: Readonly<Gathered>, part: GatheredPart): number {
    switch (part) {
        case GatheredPart.Scrap:
            return scrap;
        case GatheredPart.PipePieces:
            return pipePieces;
    }
}

export class WorkHudSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _counts = this.createEntityQuery([GatheredCount]);
    private readonly _works = this.createEntityQuery([PipeWork]);
    private readonly _hud = new SpawnedPiece(this, HUD_PIECE);
    private readonly _prompt = new SpawnedPiece(this, PROMPT_PIECE);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(ScreensConfig);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const {resources} = this.world;
        if (!this._hud.exists) this._hud.spawn(requirePrefab(resources.get(ScreensConfig).hudPrefab, HUD_PREFAB_FIELD, SCREENS_CONFIG_FILE));
        if (!this._prompt.exists) this._prompt.spawn(requirePrefab(resources.get(ScreensConfig).usePromptPrefab, PROMPT_PREFAB_FIELD, SCREENS_CONFIG_FILE));
        const own = ownWorkerIn(this.world, this._workers), gathered = this.entityManager.getComponent<Gathered>(own, Gathered) ?? NOTHING_YET;
        this._counts.stream(COUNT_ROWS, WITH_ENTITIES).consume(({entity, count: {part}}) => writeUiText(this.world, entity, String(countOf(gathered, part))));
        const builder = builderWordsOf(this.world, this.entityManager, own, this._works, resources.get(ScreensConfig).shape);
        this.showUse(this.useWordsOf(own, builder));
        this.showShapeButton(builder);
    }

    private useWordsOf(own: ReturnType<typeof ownWorkerIn>, builder: BuilderWords | undefined): UseWords {
        const {resources} = this.world, entities = this.entityManager, interactor = entities.getComponent<Interactor>(own, Interactor), worker = entities.getComponent<Worker>(own, Worker);
        if (interactor === undefined || worker === undefined) return {button: NO_WORDS, prompt: NO_WORDS};
        const other = entities.getComponent<InteractionSpot>(interactor.spotForOtherTool, InteractionSpot);
        return useWordsFor({
            actionOrNone: entities.getComponent<InteractionSpot>(interactor.spot, InteractionSpot)?.action ?? (this.standsBeforeSoftRock(own) ? resources.get(ScreensConfig).use.clear : undefined),
            missingToolOrNone: other?.tool,
            hasJob: worker.job !== NO_JOB,
            shapeOrNone: builder?.isAtGap === true ? builder.shape : undefined,
            lacksPieces: builder?.lacksPieces === true,
        }, {...resources.get(ScreensConfig).use, shapeKey: resources.get(ScreensConfig).shape.key}, lastInputDeviceOf(this.world));
    }

    private standsBeforeSoftRock(own: ReturnType<typeof ownWorkerIn>): boolean {
        const {resources} = this.world, tiles = resources.getOrCreate(LandTiles), at = this.entityManager.getComponent<LocalPosition>(own, LocalPosition), tool = this.entityManager.getComponent<GroundTool>(own, GroundTool);
        if (at === undefined || tool === undefined || !tiles.find(this.world)) return false;
        const {x, y} = ALONG[tool.facing], {reachUnits} = resources.get(UnderworksConfig).clearing;
        return tiles.canClear(at.x + x * reachUnits, at.y + y * reachUnits);
    }

    private showShapeButton(builder: BuilderWords | undefined): void {
        const buttons = this.world.resources.tryGet(TouchControls)?.buttons, index = buttons?.findIndex(({button}) => button === SHAPE_BUTTON) ?? NOT_FOUND;
        if (buttons === undefined) return;
        if (builder === undefined) {
            if (index !== NOT_FOUND) buttons.splice(index, ONE_BUTTON);
            return;
        }
        const label = builder.shape.toUpperCase();
        if (index === NOT_FOUND) buttons.push(Object.assign(new TouchControlsButton(), {button: SHAPE_BUTTON, label}));
        else if (buttons[index].label !== label) buttons[index].label = label;
    }

    private showUse({button, prompt}: UseWords): void {
        const touch = this.world.resources.tryGet(TouchControls)?.buttons.find(each => each.button === GamepadButton.South), label = button.toUpperCase();
        if (touch !== undefined && touch.label !== label) touch.label = label;
        if (prompt !== NO_WORDS) writeUiText(this.world, this._prompt.entity, prompt);
        this._prompt.show(prompt !== NO_WORDS);
    }
}
