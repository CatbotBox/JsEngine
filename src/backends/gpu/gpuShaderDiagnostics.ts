import type {GpuShader} from "./gpuTypes";

const FIRST_LINE_NUMBER = 1;

export function surfaceShaderFailureMessage(shaderName: string, reason: string): string {
    return `GPU surface shader "${shaderName}" is drawn with the built-in lit shader instead: ${reason}`;
}

export function describeCompilationErrors(shader: GpuShader, messages: readonly GPUCompilationMessage[]): string {
    const lines = shader.code.split("\n");
    return messages.map(message => {
        const line = message.lineNum >= FIRST_LINE_NUMBER ? `\n    ${lines[message.lineNum - FIRST_LINE_NUMBER]?.trim() ?? ""}` : "";
        return `\nline ${message.lineNum}:${message.linePos}: ${message.message}${line}`;
    }).join("");
}
