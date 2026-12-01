import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {HostCommands} from "../hostCommands/hostCommands";
import {applyGamepadActions} from "./gamepadActions";
import {Gamepads} from "./gamepads";
import {GamepadLayouts} from "./gamepadLayouts";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "./gamepadCommands";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, effectiveGamepadPollIntervalMs, GamepadSettings} from "./gamepadSettings";
import {GamepadStickRepeats} from "./gamepadStickRepeats";
import {Input} from "./input";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {InputSystem} from "./inputSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import type {SystemCtor} from "../core/system";

export class GamepadInputSystem extends System {
    private readonly defaultSettings = new GamepadSettings();
    private lastSentPollIntervalMs = DEFAULT_GAMEPAD_POLL_INTERVAL_MS;

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, SimulationSystemGroup];
    }

    protected override onCreate(): void {
        const resources = this.world.resources;
        resources.getOrCreate(Gamepads).useHostCommands(resources.getOrCreate(HostCommands));
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const settings = resources.tryGet(GamepadSettings) ?? this.defaultSettings;
        const input = resources.getOrCreate(Input);
        const gamepads = resources.getOrCreate(Gamepads);
        const commands = resources.getOrCreate(HostCommands);
        gamepads.useHostCommands(commands);
        this.sendPollInterval(commands, effectiveGamepadPollIntervalMs(settings.pollIntervalMs));
        const stickRepeats = resources.getOrCreate(GamepadStickRepeats);
        stickRepeats.beginFrame();
        gamepads.beginFrame(input.events, settings, resources.tryGet(GamepadLayouts));
        applyGamepadActions(input, gamepads, stickRepeats, settings, this.world.time.deltaTimeMs);
    }

    private sendPollInterval(commands: HostCommands, pollIntervalMs: number): void {
        if (pollIntervalMs === this.lastSentPollIntervalMs) return;
        this.lastSentPollIntervalMs = pollIntervalMs;
        commands.beginRecord(commands.channel(GAMEPAD_CHANNEL_NAME), GAMEPAD_OPCODES.setPollInterval);
        commands.pushField(pollIntervalMs);
    }
}
