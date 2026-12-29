import { quitApplication } from "../../platform/tauri/lifecycle";
import { flushPendingWrites } from "../../shared/pendingWrites";

export async function quitAfterWrites(): Promise<void> {
  await flushPendingWrites();
  await quitApplication();
}
