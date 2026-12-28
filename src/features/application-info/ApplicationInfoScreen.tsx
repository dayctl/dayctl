import { useEffect, useState } from "react";
import { getAppInfo } from "../../platform/tauri/appInfo";
import type { AppInfo } from "../../platform/tauri/appInfo";

export function ApplicationInfoScreen() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    getAppInfo().then(
      (info) => active && setAppInfo(info),
      () => active && setFailed(true),
    );

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="w-full max-w-[28rem] text-center" aria-labelledby="application-name">
      <p className="mb-3 mt-0 text-sm tracking-label text-secondary">Application information</p>
      <h1
        id="application-name"
        className="m-0 text-[length:var(--font-size-display)] font-semibold leading-none tracking-tight"
      >
        {appInfo?.name ?? "dayctl"}
      </h1>
      {appInfo ? (
        <p className="mb-0 mt-4 text-base text-secondary">Version {appInfo.version}</p>
      ) : failed ? (
        <p className="mb-0 mt-4 text-base text-secondary" role="alert">
          Application information could not be loaded.
        </p>
      ) : (
        <p className="mb-0 mt-4 text-base text-secondary" role="status">
          Loading application information…
        </p>
      )}
    </section>
  );
}
