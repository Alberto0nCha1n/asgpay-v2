import { openApi } from "@/lib/docs";
import { baseUrl } from "@/lib/links";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  return Response.json(openApi(baseUrl(req)), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } });
}
