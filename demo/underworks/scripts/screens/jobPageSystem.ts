import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {GhostOwner} from "@jsengine/engine/network";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {writeUiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {JobsConfig, ScreensConfig} from "../../generated/resources";
import {NO_JOB, Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {ownWorkerIn} from "../jobs/look/ownWorker";
import {jobPageTextsOf} from "./jobPageTexts";
import type {JobPageTexts} from "./jobPageTexts";
import {JobPagePart, PageText} from "./screenComponents";

const SCREENS_CONFIG_FILE = "assets/screens.asset.json";
const PAGE_PREFAB_FIELD = "ScreensConfig.jobPagePrefab";
const PAGE_PIECE = "underworks.jobPage";
const PART_ROWS = {read: {part: JobPagePart}};
const WITH_ENTITIES = {includeEntity: true} as const;
const CLOSED = false;

function textOf({name, does, branches}: JobPageTexts, part: PageText): string {
    switch (part) {
        case PageText.Name:
            return name;
        case PageText.Does:
            return does;
        case PageText.Branches:
            return branches;
    }
}

export class JobPageSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _parts = this.createEntityQuery([JobPagePart]);
    private readonly _page = new SpawnedPiece(this, PAGE_PIECE);
    private _isOpen = CLOSED;
    private _actions!: ProjectInputActions;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(ScreensConfig);
        this.requireAnyForUpdate(this._workers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources} = this.world, config = resources.get(ScreensConfig), jobs = resources.get(JobsConfig), input = resources.get(Input);
        if (!this._page.exists) this._page.spawn(requirePrefab(config.jobPagePrefab, PAGE_PREFAB_FIELD, SCREENS_CONFIG_FILE));
        if (input.actionPressed(this._actions.jobPage)) this._isOpen = !this._isOpen;
        else if (input.actionPressed(this._actions.talk)) this._isOpen = CLOSED;
        this._page.show(this._isOpen);
        const number = this.entityManager.getComponent<Worker>(ownWorkerIn(this.world, this._workers), Worker)?.job ?? NO_JOB, texts = jobPageTextsOf(jobs, jobOf(jobs, number), config.jobPage);
        this._parts.stream(PART_ROWS, WITH_ENTITIES).consume(({entity, part: {part}}) => writeUiText(this.world, entity, textOf(texts, part)));
    }
}
