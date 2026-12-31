import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (body: object, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    if (req.method !== "POST") {
      return respond({ error: "Method not allowed" }, 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return respond({ error: "Authentication required" }, 401);
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user: caller }, error: authError } =
      await callerClient.auth.getUser();

    if (authError || !caller) {
      return respond({ error: "Invalid session" }, 401);
    }

    const { data: callerProfile, error: profileError } =
      await callerClient
        .from("profiles")
        .select("role, is_approved")
        .eq("id", caller.id)
        .single();

    if (
      profileError ||
      callerProfile?.role !== "super_admin" ||
      callerProfile?.is_approved !== true
    ) {
      return respond({ error: "Super Administrator access required" }, 403);
    }

    const { email, full_name, role } = await req.json();

    if (
      typeof email !== "string" ||
      typeof full_name !== "string" ||
      !["admin", "editor", "reporter"].includes(role)
    ) {
      return respond({ error: "Invalid invitation details" }, 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = full_name.trim();

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
      !normalizedName ||
      normalizedName.length > 100
    ) {
      return respond({ error: "Enter a valid email and name" }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceKey);

    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(
      normalizedEmail,
      {
        data: { full_name: normalizedName },
      }
    );

    if (error) {
      return respond({ error: error.message }, 400);
    }

    // The database trigger creates the profile.
    // Wait briefly, then assign the invited role while keeping approval false.
    let profileUpdated = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const { error: updateError } = await adminClient
        .from("profiles")
        .update({ role, is_approved: false, full_name: normalizedName })
        .eq("id", data.user.id);

      if (!updateError) {
        profileUpdated = true;
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    if (!profileUpdated) {
      return respond({
        error: "Invitation created, but profile setup needs administrator attention.",
        user_id: data.user.id,
      }, 500);
    }

    return respond({
      success: true,
      message: "Invitation sent successfully. Account approval is still required.",
    });
  } catch (error) {
    console.error("Invitation error:", error);
    return respond({ error: "An unexpected server error occurred" }, 500);
  }
});
