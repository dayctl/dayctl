import { useEffect, useMemo, useRef, useState } from "react";

import { openWindowChannel } from "../../shared/windowChannel";
import type { WindowChannel } from "../../shared/windowChannel";
import type { UpdateState } from "./update.types";
import type { UpdateController } from "./updateContext";

const CHANNEL = "dayctl.updates";

const ACTIONS = ["check", "download", "install", "retry", "retryActivation"] as const;
type UpdateAction = (typeof ACTIONS)[number];

type UpdateMessage =
  | { type: "request" }
  | { type: "action"; action: UpdateAction }
  | { type: "state"; supported: boolean; state: UpdateState };

export function useUpdateHost(controller: UpdateController): void {
  const latest = useRef(controller);
  const channel = useRef<WindowChannel<UpdateMessage> | null>(null);
  const { supported, state } = controller;

  useEffect(() => {
    latest.current = controller;
  });

  useEffect(() => {
    const current = openWindowChannel<UpdateMessage>(CHANNEL, (message) => {
      const { supported, state } = latest.current;

      if (message.type === "request") current.post({ type: "state", supported, state });
      if (message.type === "action" && ACTIONS.includes(message.action)) {
        void latest.current[message.action]();
      }
    });

    channel.current = current;

    return () => {
      channel.current = null;
      current.close();
    };
  }, []);

  useEffect(() => channel.current?.post({ type: "state", supported, state }), [supported, state]);
}

export function useRemoteUpdates(): UpdateController {
  const [remote, setRemote] = useState<{ supported: boolean; state: UpdateState }>({
    supported: false,
    state: { status: "idle" },
  });
  const channel = useRef<WindowChannel<UpdateMessage> | null>(null);

  useEffect(() => {
    const current = openWindowChannel<UpdateMessage>(CHANNEL, (message) => {
      if (message.type === "state")
        setRemote({ supported: message.supported, state: message.state });
    });

    channel.current = current;
    current.post({ type: "request" });

    return () => {
      channel.current = null;
      current.close();
    };
  }, []);

  return useMemo(() => {
    const send = (action: UpdateAction) => {
      channel.current?.post({ type: "action", action });

      return Promise.resolve();
    };

    return {
      ...remote,
      noticeVisible: false,
      check: () => send("check"),
      download: () => send("download"),
      retry: () => send("retry"),
      install: () => send("install").then(() => false),
      retryActivation: () => send("retryActivation").then(() => false),
      registerInstallSafety: () => () => undefined,
      requestQuit: () => Promise.resolve(),
      dismiss: () => undefined,
    };
  }, [remote]);
}
