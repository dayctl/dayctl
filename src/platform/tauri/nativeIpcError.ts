export class NativeIpcError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "NativeIpcError";
  }
}

export function toNativeIpcError(reason: unknown, fallback: string): NativeIpcError {
  if (
    typeof reason === "object" &&
    reason !== null &&
    "code" in reason &&
    typeof reason.code === "string" &&
    "message" in reason &&
    typeof reason.message === "string"
  ) {
    return new NativeIpcError(
      reason.code,
      reason.message,
      "detail" in reason && typeof reason.detail === "string" ? reason.detail : undefined,
    );
  }

  return new NativeIpcError("NATIVE_ERROR", fallback);
}
