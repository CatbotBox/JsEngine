import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES} from "../../engine/audio/audioCommands";
import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import type {PageHostContext} from "../../hosts/web/pageHostFeature";
import type {WebAudioPageFeature} from "../../hosts/web/webAudioPageFeature";
import type {HostCommandsMessage} from "../../hosts/web/worldWorkerProtocol";
import {isEditorEventMessage} from "../editorProtocolGuards";
import type {EditorEvent} from "../editorProtocol";
import type {EditorSessionAudio} from "../model/editorSession";
import {AUDIO_COUNTS_HOOK} from "../project/editorUiHooks";
import type {AudioCounts} from "../project/editorUiHooks";

export interface EditorMessageSource {
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

const NO_LIVE_VOICES = 0;

function isStopToEditMode(event: EditorEvent): boolean {
    return event.kind === "modeChanged" && event.mode === "edit";
}

function nothingToClose(): void {
}

export class SessionAudio implements EditorSessionAudio {
    private readonly reader = new HostCommandReader();
    private plays = 0;
    private suspends = 0;
    private resumes = 0;
    private stopAlls = 0;
    private countsElement: HTMLElement | undefined;
    private uninstall: () => void = nothingToClose;

    public constructor(private readonly feature: WebAudioPageFeature) {
    }

    public get counts(): AudioCounts {
        return {plays: this.plays, suspends: this.suspends, resumes: this.resumes, stopAlls: this.stopAlls, liveVoices: this.feature.player?.voiceCount ?? NO_LIVE_VOICES};
    }

    public install(context: PageHostContext, editorMessages: EditorMessageSource): void {
        this.countsElement = context.container;
        const uninstallFeature = this.feature.install(context);
        const stopCounting = context.page.onHostCommands(message => this.countRecords(message));
        editorMessages.addEventListener("message", event => {
            if (isEditorEventMessage(event.data) && isStopToEditMode(event.data.event)) this.stopAll();
        });
        this.uninstall = () => {
            stopCounting();
            uninstallFeature();
        };
    }

    public unlock(): void {
        if (this.feature.player !== undefined) this.feature.unlock();
    }

    public close(): void {
        const uninstall = this.uninstall;
        this.uninstall = nothingToClose;
        uninstall();
    }

    private stopAll(): void {
        const player = this.feature.player;
        if (player === undefined) return;
        player.stopAll();
        this.showCounts();
    }

    private countRecords(message: HostCommandsMessage): void {
        const reader = this.reader;
        reader.reset(message);
        let audioSeen = false;
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            audioSeen = true;
            this.count(reader.opcode);
        }
        if (audioSeen) this.showCounts();
    }

    private count(opcode: number): void {
        switch (opcode) {
            case AUDIO_OPCODES.play:
                this.plays++;
                return;
            case AUDIO_OPCODES.suspend:
                this.suspends++;
                return;
            case AUDIO_OPCODES.resume:
                this.resumes++;
                return;
            case AUDIO_OPCODES.stopAll:
                this.stopAlls++;
                return;
        }
    }

    private showCounts(): void {
        this.countsElement?.setAttribute(AUDIO_COUNTS_HOOK, JSON.stringify(this.counts));
    }
}
