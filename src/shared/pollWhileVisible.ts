export function pollWhileVisible(task: () => void, interval: number): () => void {
  const refresh = () => {
    if (document.visibilityState === "visible") task();
  };
  const poll = window.setInterval(refresh, interval);

  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);

  return () => {
    window.clearInterval(poll);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}
