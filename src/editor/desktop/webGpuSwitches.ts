export interface ChromiumSwitch {
    readonly name: string;
    readonly value?: string;
}

const LINUX_PLATFORM = "linux";
const NO_SWITCHES: readonly ChromiumSwitch[] = [];
const LINUX_WEBGPU_SWITCHES: readonly ChromiumSwitch[] = [
    {name: "enable-features", value: "Vulkan"},
    {name: "disable-vulkan-surface"},
];

export function webGpuSwitchesFor(platform: string): readonly ChromiumSwitch[] {
    return platform === LINUX_PLATFORM ? LINUX_WEBGPU_SWITCHES : NO_SWITCHES;
}
