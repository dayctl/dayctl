import { NativeIpcError } from "../tauri/nativeIpcError";

const refuse = () =>
  Promise.reject(
    new NativeIpcError("NATIVE_UNAVAILABLE", "This is only available in the installed app."),
  );

export const isTauri = () => false;
export const invoke = refuse;
export const listen = refuse;
export const check = refuse;
export const getCurrentWindow = () => ({ label: "browser" });
