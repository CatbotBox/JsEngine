import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {TanksConfig} from "../../generated/resources";
import {tanksProgressOf} from "../progress/progress";
import type {NewRecord} from "../progress/progress";
import {TanksProgressSystem} from "../progress/progressSystem";
import {TankSoundPlayer} from "./tankSoundPlayer";

const NO_TIME_LEFT_MS = 0;

export class RecordSoundSystem extends System {
    private _sounds!: TankSoundPlayer;
    private _cuedRecord: NewRecord | undefined;
    private _cuePending = false;
    private _remainingMs = NO_TIME_LEFT_MS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksProgressSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
    }

    onUpdate(): void {
        const record = tanksProgressOf(this.world).newRecord, records = this.world.resources.get(TanksConfig).records;
        if (record !== this._cuedRecord) {
            this._cuedRecord = record;
            this._cuePending = record !== undefined;
            this._remainingMs = records.newRecordSoundDelayMs;
        }
        if (!this._cuePending) return;
        this._remainingMs -= this.world.time.deltaTimeMs;
        if (this._remainingMs > NO_TIME_LEFT_MS) return;
        this._cuePending = false;
        this._sounds.playEverywhere(this.world, records.newRecordSound);
    }
}
