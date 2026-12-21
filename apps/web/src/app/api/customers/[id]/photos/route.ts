import { clientFromRequest, jsonError } from "@/server/bearer";
import { customerPhotos } from "@/server/customer-photos";
import { isUuid } from "@/lib/uuid";

/** Every photo from a customer's jobs, for the apps' customer page (phones keep recent jobs). */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/customers/[id]/photos">,
) {
  const { id } = await params;
  const db = await clientFromRequest(request);
  if (!db) return jsonError("Sign in again to continue.", 401);
  if (!isUuid(id)) return jsonError("That customer wasn’t found.", 404);
  try {
    return Response.json({ photos: await customerPhotos(db, id) });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
