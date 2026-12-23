import { run } from "./process.mjs";

export const expectedNode = "v24.24.0";
export const expectedPnpm = "12.25.1";
export const expectedRust = "rustc 1.97.1";
export const cargoTools = { "cargo-deny": "0.20.2", "cargo-about": "0.9.3" };

export async function inspectEnvironment({
  native = false,
  licenseTools = true,
  pnpm = true,
  rust = true,
} = {}) {
  const checks = [
    ["node", ["--version"], expectedNode],
    ...(pnpm ? [["pnpm", ["--version"], expectedPnpm]] : []),
    ...(rust
      ? [
          ["rustc", ["--version"], expectedRust],
          ["cargo", ["fmt", "--version"], null],
          ["cargo", ["clippy", "--version"], null],
        ]
      : []),
    ...(rust && licenseTools
      ? [
          ["cargo", ["deny", "--version"], cargoTools["cargo-deny"]],
          ["cargo", ["about", "--version"], cargoTools["cargo-about"]],
        ]
      : []),
  ];
  const failures = [];

  for (const [command, args, expected] of checks) {
    const result = await run(command, args, { inherit: false });
    const actual = `${result.stdout}${result.stderr}`.trim();
    if (
      result.code !== 0 ||
      (expected && !(command === "rustc" ? actual.startsWith(expected) : actual.endsWith(expected)))
    ) {
      failures.push(
        `${command} ${args.join(" ")}: expected ${expected ?? "installed"}; found ${actual || "missing"}`,
      );
    }
  }

  if (native) {
    const platform = await run("uname", ["-s"], { inherit: false });
    if (platform.stdout.trim() !== "Darwin")
      failures.push("Native build requires macOS and Xcode.");
    for (const [command, args] of [
      ["xcodebuild", ["-version"]],
      ["xcrun", ["--sdk", "macosx", "--show-sdk-version"]],
    ]) {
      const result = await run(command, args, { inherit: false });
      if (result.code !== 0)
        failures.push(`${command} unavailable; install Xcode and select it with xcode-select.`);
      if (command === "xcodebuild" && !result.stdout.startsWith("Xcode 27."))
        failures.push(`Expected Xcode 27; found ${result.stdout.split("\n")[0] || "unavailable"}.`);
    }
    const targets = await run("rustup", ["target", "list", "--installed"], { inherit: false });
    for (const target of ["aarch64-apple-darwin", "x86_64-apple-darwin"]) {
      if (!targets.stdout.split(/\s+/).includes(target))
        failures.push(`Missing Rust target ${target}; run rustup target add ${target}.`);
    }
  }

  const git = await run("git", ["rev-parse", "--show-toplevel"], { inherit: false });
  if (git.code !== 0) failures.push("Not inside a Git repository.");
  const disk = await run("df", ["-Pk", "."], { inherit: false });
  const availableKb = Number(disk.stdout.trim().split(/\s+/).at(-3));
  if (rust && Number.isFinite(availableKb) && availableKb < 20_000_000)
    failures.push("Less than 20 GB free; clear space before validation.");

  return {
    failures,
    checks,
    availableGb: Number.isFinite(availableKb) ? Math.floor(availableKb / 1_000_000) : null,
  };
}

const INHERITED = [
  "PATH",
  "SHELL",
  "USER",
  "LOGNAME",
  "TERM",
  "TMPDIR",
  "DEVELOPER_DIR",
  "SDKROOT",
  "MACOSX_DEPLOYMENT_TARGET",
  "RUSTFLAGS",
  "NO_COLOR",
  "DAYCTL_ARTIFACTS",
];

export function cleanEnvironment(temp, cache = null) {
  const env = Object.fromEntries(
    INHERITED.filter((key) => key in process.env).map((key) => [key, process.env[key]]),
  );
  env.CI = "true";
  env.TZ = "UTC";
  env.LANG = "en_US.UTF-8";
  env.GIT_TERMINAL_PROMPT = "0";
  env.HOME = `${temp}/home`;
  const reusable = cache ?? temp;
  env.CARGO_HOME = `${reusable}/cargo`;
  env.PATH = `${env.CARGO_HOME}/bin:${process.env.PATH}`;
  env.CARGO_TARGET_DIR = `${reusable}/cargo-target`;
  env.CARGO_PROFILE_DEV_DEBUG = "0";
  env.PNPM_STORE_DIR = `${reusable}/pnpm-store`;
  env.PNPM_CACHE_DIR = `${reusable}/pnpm-cache`;
  env.COREPACK_HOME = `${reusable}/corepack`;
  env.PLAYWRIGHT_BROWSERS_PATH = `${reusable}/browsers`;
  if (cache) env.CARGO_INCREMENTAL = "0";
  env.NPM_CONFIG_USERCONFIG = "/dev/null";
  env.RUSTUP_HOME = process.env.RUSTUP_HOME ?? `${process.env.HOME}/.rustup`;
  return env;
}
