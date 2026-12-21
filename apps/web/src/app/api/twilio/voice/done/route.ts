import { twiml } from "@/server/twilio";
import { twilioParams } from "@/server/twilio-route";
import { voicemailDone } from "@/server/texting";

/** The caller finished their voicemail. */
export async function POST(request: Request) {
  const t = await twilioParams(request);
  if (t instanceof Response) return t;
  await voicemailDone(t.params);
  return twiml("<Hangup/>");
}
