export interface ChromiumSwitch {
    readonly name: string;
    readonly value?: string;
}

const LINUX_PLATFORM = "linux";
const NO_SWITCHES: readonly ChromiumSwitch[] = [];
// Without enable-unsafe-webgpu and ANGLE on Vulkan, Electron on Linux finds no WebGPU adapter
// (seen under Xvfb on an NVIDIA card), and the editor falls back to pixels.
const LINUX_WEBGPU_SWITCHES: readonly ChromiumSwitch[] = [
    {name: "enable-unsafe-webgpu"},
    {name: "use-angle", value: "vulkan"},
    {name: "enable-features", value: "Vulkan"},
    {name: "disable-vulkan-surface"},
];

export function webGpuSwitchesFor(platform: string): readonly ChromiumSwitch[] {
    return platform === LINUX_PLATFORM ? LINUX_WEBGPU_SWITCHES : NO_SWITCHES;
}
