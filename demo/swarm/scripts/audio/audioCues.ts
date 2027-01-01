import {NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioVoice} from "@jsengine/engine/audio";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {augmentsOwned} from "../augments/augmentPicks";
import {onLastLife} from "../ui/hud/hudValues";
import {swarmProgressOf} from "../progress/progress";
import type {NewHighScore} from "../progress/progress";
import {SwarmProgressSystem} from "../progress/progressSystem";
import {playAugmentOfferedSound, playAugmentPickedSound, playNewHighScoreSound, playRerollSound, playSkipSound} from "./cueSounds";
import {startHeartbeat, stopHeartbeat} from "./sounds";

const CHOICE_SEPARATOR = ",";
const NO_WAIT_MS = 0;
const NOTHING_OWNED = 0;

export class SwarmAudioCueSystem extends System {
    private _observed = false;
    private _wasChoosing = false;
    private _owned = NOTHING_OWNED;
    private _rerolls = 0;
    private _choices = "";
    private _heartbeat: AudioVoice = NO_AUDIO_VOICE;
    private _newHighScore: NewHighScore | undefined;
    private _highScorePending = false;
    private _highScoreWaitMs = NO_WAIT_MS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmProgressSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), config = this.world.resources.get(SwarmConfig);
        this.cueAugments(state);
        this.followLastLife(state, config.audioCues.heartbeatVolume);
        this.cueNewHighScore(state, config.audioCues.newHighScoreDelayMs);
    }

    private cueAugments(state: SwarmState): void {
        const choosing = state.phase === SwarmPhase.Choosing, owned = augmentsOwned(state.augmentPicks), choices = state.augmentChoices.join(CHOICE_SEPARATOR);
        if (this._observed) {
            const choicesChanged = choices !== this._choices;
            const picked = owned > this._owned;
            const rerolled = choosing && this._wasChoosing && choicesChanged && state.rerolls < this._rerolls;
            const skipped = this._wasChoosing && !picked && !rerolled && (state.phase === SwarmPhase.Playing || (choosing && choicesChanged));
            const offered = choosing && (!this._wasChoosing || (choicesChanged && !rerolled));
            if (picked) playAugmentPickedSound(this.world);
            if (rerolled) playRerollSound(this.world);
            if (skipped) playSkipSound(this.world);
            if (offered) playAugmentOfferedSound(this.world);
        }
        this._observed = true;
        this._wasChoosing = choosing;
        this._owned = owned;
        this._rerolls = state.rerolls;
        this._choices = choices;
    }

    private followLastLife(state: SwarmState, volume: number): void {
        const wanted = onLastLife(state) && !state.paused;
        if (wanted && this._heartbeat === NO_AUDIO_VOICE) this._heartbeat = startHeartbeat(this.world, volume);
        else if (!wanted) this.silenceHeartbeat();
    }

    private silenceHeartbeat(): void {
        if (this._heartbeat === NO_AUDIO_VOICE) return;
        stopHeartbeat(this.world, this._heartbeat);
        this._heartbeat = NO_AUDIO_VOICE;
    }

    private cueNewHighScore(state: SwarmState, delayMs: number): void {
        const recorded = swarmProgressOf(this.world).newHighScore;
        if (recorded !== undefined && recorded !== this._newHighScore) {
            this._highScorePending = true;
            this._highScoreWaitMs = delayMs;
        }
        this._newHighScore = recorded;
        if (!this._highScorePending) return;
        if (state.phase !== SwarmPhase.GameOver) {
            this._highScorePending = false;
            return;
        }
        this._highScoreWaitMs -= this.world.time.deltaTimeMs;
        if (this._highScoreWaitMs > NO_WAIT_MS) return;
        this._highScorePending = false;
        playNewHighScoreSound(this.world);
    }
}
