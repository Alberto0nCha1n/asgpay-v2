import { agentsMd } from "@/lib/docs";
import { baseUrl } from "@/lib/links";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  return new Response(agentsMd(baseUrl(req)), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } });
}
