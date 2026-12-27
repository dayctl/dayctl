export interface WindowChannel<Message> {
  post: (message: Message) => void;
  close: () => void;
}

export function openWindowChannel<Message>(
  name: string,
  onMessage: (message: Message) => void,
): WindowChannel<Message> {
  if (typeof BroadcastChannel === "undefined") {
    return { post: () => undefined, close: () => undefined };
  }

  const channel = new BroadcastChannel(name);

  channel.onmessage = ({ data }: MessageEvent<Message>) => onMessage(data);

  return {
    post: (message) => channel.postMessage(message),
    close: () => {
      channel.onmessage = null;
      channel.close();
    },
  };
}
