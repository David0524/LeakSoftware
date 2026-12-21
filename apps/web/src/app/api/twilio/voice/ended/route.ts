import { ok, twilioParams } from "@/server/twilio-route";
import { callEnded } from "@/server/texting";

// Waits a few seconds after answering, for the call's last webhooks (texting.ts callEnded).
export const maxDuration = 60;

/** A call to a company number ended: a missed call notifies the team. */
export async function POST(request: Request) {
  const t = await twilioParams(request);
  if (t instanceof Response) return t;
  await callEnded(t.params);
  return ok();
}
