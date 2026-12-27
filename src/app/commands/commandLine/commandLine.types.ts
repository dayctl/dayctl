export interface CommandLineEntry {
  name: string;
  usage: string;
  description: string;
}

export type CommandLineResult<TAction> =
  { ok: true; action: TAction; description?: string } | { ok: false; message: string };

export interface CommandLineDefinition<TAction> {
  parse: (input: string) => CommandLineResult<TAction>;
  suggest: (input: string) => readonly CommandLineEntry[];
  describe?: (input: string) => string | null;
}
