import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GamepadButton, lastInputDeviceOf, TouchControls, TouchControlsButton} from "@jsengine/engine/input";
import {InteractionSpot, Interactor} from "@jsengine/engine/interaction";
import {itemKindsOf} from "@jsengine/engine/items";
import {GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {writeUiText} from "@jsengine/engine/ui";
import {JobsConfig, ScreensConfig, MmoConfig} from "../../generated/resources";
import {LandTiles} from "../land/landTiles";
import {craftWordsOf} from "../crafting/craftWords";
import type {CraftWords} from "../crafting/craftWords";
import {ALONG} from "../diggers/clearingSystem";
import {GroundTool} from "../diggers/diggerComponents";
import {canCarry} from "../belongings/carrying";
import {ItemId} from "../belongings/itemNames";
import {belongingsOf} from "../belongings/ownBelongings";
import {GATHERS_SCRAP} from "../jobs/gatherSystem";
import {NO_JOB, Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {ownWorkerIn} from "../jobs/look/ownWorker";
import {builderWordsOf} from "../pipes/builderWords";
import type {BuilderWords} from "../pipes/builderWords";
import {PipeWork} from "../pipes/pipeComponents";
import {openScreenOf} from "./openScreen";
import {GatheredCount} from "./screenComponents";
import {ScreenName} from "./screenNames";
import {NO_WORDS, useWordsFor} from "./useWords";
import type {UseWords} from "./useWords";

const SCREENS_CONFIG_FILE = "assets/screens.asset.json";
const HUD_PREFAB_FIELD = "ScreensConfig.hudPrefab";
const HUD_PIECE = "mmo.workHud";
const PROMPT_PREFAB_FIELD = "ScreensConfig.usePromptPrefab";
const PROMPT_PIECE = "mmo.usePrompt";
const COUNT_ROWS = {read: {count: GatheredCount}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING = 0;
const SHAPE_BUTTON = GamepadButton.East;
const NOT_FOUND = -1;
const ONE_BUTTON = 1;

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
        const own = ownWorkerIn(this.world, this._workers), bag = belongingsOf(this.world, own)?.bag;
        this._counts.stream(COUNT_ROWS, WITH_ENTITIES).consume(({entity, count: {item}}) => writeUiText(this.world, entity, String(bag?.countOf(item) ?? NOTHING)));
        const builder = builderWordsOf(this.world, this.entityManager, own, this._works, resources.get(ScreensConfig).shape), craft = craftWordsOf(this.world, own);
        this.showUse(openScreenOf(this.world).is(ScreenName.Bag) ? {button: NO_WORDS, prompt: NO_WORDS} : this.useWordsOf(own, builder, craft));
        this.showChoiceButton(builder?.shape ?? (craft === undefined || craft.next === NO_WORDS ? undefined : craft.next));
    }

    private useWordsOf(own: ReturnType<typeof ownWorkerIn>, builder: BuilderWords | undefined, craft: CraftWords | undefined): UseWords {
        const {resources} = this.world, entities = this.entityManager, interactor = entities.getComponent<Interactor>(own, Interactor), worker = entities.getComponent<Worker>(own, Worker);
        if (interactor === undefined || worker === undefined) return {button: NO_WORDS, prompt: NO_WORDS};
        const other = entities.getComponent<InteractionSpot>(interactor.spotForOtherTool, InteractionSpot);
        return useWordsFor({
            actionOrNone: craft !== undefined ? craft.isMissing ? undefined : craft.action : entities.getComponent<InteractionSpot>(interactor.spot, InteractionSpot)?.action ?? (this.standsBeforeSoftRock(own) ? resources.get(ScreensConfig).use.clear : undefined),
            aboutOrNone: craft?.about,
            missingToolOrNone: other?.tool,
            hasJob: worker.job !== NO_JOB,
            shapeOrNone: builder?.isAtGap === true ? builder.shape : craft === undefined || craft.next === NO_WORDS ? undefined : craft.next,
            lacksPieces: builder?.lacksPieces === true,
            isBagFull: this.hasNoRoomForScrap(own, worker.job),
        }, {...resources.get(ScreensConfig).use, shapeKey: resources.get(ScreensConfig).shape.key}, lastInputDeviceOf(this.world));
    }

    private hasNoRoomForScrap(own: ReturnType<typeof ownWorkerIn>, job: number): boolean {
        const config = this.world.resources.get(JobsConfig), bag = belongingsOf(this.world, own)?.bag;
        return bag !== undefined && jobOf(config, job)?.activity === GATHERS_SCRAP && !canCarry(bag, itemKindsOf(this.world), ItemId.Scrap, config.gathering.scrapEachStrike);
    }

    private standsBeforeSoftRock(own: ReturnType<typeof ownWorkerIn>): boolean {
        const {resources} = this.world, tiles = resources.getOrCreate(LandTiles), at = this.entityManager.getComponent<LocalPosition>(own, LocalPosition), tool = this.entityManager.getComponent<GroundTool>(own, GroundTool);
        if (at === undefined || tool === undefined || !tiles.find(this.world)) return false;
        const {x, y} = ALONG[tool.facing], {reachUnits} = resources.get(MmoConfig).clearing;
        return tiles.canClear(at.x + x * reachUnits, at.y + y * reachUnits);
    }

    private showChoiceButton(wordOrNone: string | undefined): void {
        const buttons = this.world.resources.tryGet(TouchControls)?.buttons, index = buttons?.findIndex(({button}) => button === SHAPE_BUTTON) ?? NOT_FOUND;
        if (buttons === undefined) return;
        if (wordOrNone === undefined) {
            if (index !== NOT_FOUND) buttons.splice(index, ONE_BUTTON);
            return;
        }
        const label = wordOrNone.toUpperCase();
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
