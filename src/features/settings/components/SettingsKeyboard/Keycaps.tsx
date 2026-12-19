import { getKeycaps } from "../../../../app/keyboard/sequenceFormat";

export function Keycaps({ sequence }: { sequence: string }) {
  return (
    <span className="settings-keymap__caps">
      {getKeycaps(sequence).map((token, index) => (
        <span key={index} className="settings-keymap__token">
          {token.map((cap, position) => (
            <kbd key={position}>{cap}</kbd>
          ))}
        </span>
      ))}
    </span>
  );
}
