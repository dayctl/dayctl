const STEPS: Partial<Record<string, -1 | 1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

function findInNextRow(buttons: HTMLButtonElement[], current: HTMLButtonElement, step: -1 | 1) {
  const from = current.getBoundingClientRect();
  const distance = (button: HTMLButtonElement) => {
    const { top, left } = button.getBoundingClientRect();
    return Math.abs(top - from.top) * 4 + Math.abs(left - from.left);
  };

  return buttons
    .filter((button) => (button.getBoundingClientRect().top - from.top) * step > 1)
    .sort((a, b) => distance(a) - distance(b))[0];
}

export function moveChoice(container: HTMLElement, key: string): boolean {
  const buttons = [...container.querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const step = STEPS[key];
  let target: HTMLButtonElement | undefined;

  if (key === "Home") target = buttons[0];
  else if (key === "End") target = buttons[buttons.length - 1];
  else if (step) {
    const vertical = key === "ArrowDown" || key === "ArrowUp";

    target =
      (vertical && index >= 0 ? findInNextRow(buttons, buttons[index], step) : undefined) ??
      buttons[(index + step + buttons.length) % buttons.length];
  }

  target?.focus();
  return target !== undefined;
}
