import { ok, twilioParams } from "@/server/twilio-route";
import { voicemailRecorded } from "@/server/texting";

// A new voicemail waits up to 30 seconds after answering for its transcript (texting.ts).
export const maxDuration = 60;

/** A voicemail was recorded. */
export async function POST(request: Request) {
  const t = await twilioParams(request);
  if (t instanceof Response) return t;
  await voicemailRecorded(t.params);
  return ok();
}
