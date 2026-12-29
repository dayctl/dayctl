export function afterNextPaint(run: () => void): () => void {
  let timer: number | undefined;
  const frame = requestAnimationFrame(() => {
    timer = window.setTimeout(run);
  });

  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}
