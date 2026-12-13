// TEMPORARY connection test — delete once real queries exist.
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  // No tables exist yet, so query a missing one: PostgREST answering
  // "table not found" (PGRST205) proves URL + key + network all work.
  const { error } = await supabase.from("_connection_check").select("*").limit(1);

  const ok = !error || error.code === "PGRST205";
  return Response.json(
    ok ? { ok: true } : { ok: false, code: error.code, message: error.message },
    { status: ok ? 200 : 503 },
  );
}
