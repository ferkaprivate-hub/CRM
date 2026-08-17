import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function phoneToEmail(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  return `${digits}@educenter.app`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminId = userData.user.id;
    const { data: adminCheck } = await supabase
      .from("platform_admins")
      .select("id")
      .eq("id", adminId)
      .maybeSingle();

    if (!adminCheck) {
      return new Response(JSON.stringify({ error: "Not authorized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { requestId, phone, tempPassword } = await req.json();
    if (!requestId || !phone || !tempPassword) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: request, error: reqErr } = await supabase
      .from("registration_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (reqErr || !request) {
      return new Response(JSON.stringify({ error: "Request not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (request.status === "approved") {
      return new Response(JSON.stringify({ error: "Request already approved" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create the organization
    const { data: org, error: orgErr } = await supabase
      .from("organizations")
      .insert({
        name: request.org_name,
        type: request.org_type,
        phone: request.phone,
        status: "active",
      })
      .select()
      .single();

    if (orgErr || !org) {
      return new Response(JSON.stringify({ error: "Failed to create organization" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate internal email from phone number
    const email = phoneToEmail(phone);

    // Create the auth user
    const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
    });

    if (authErr || !authUser.user) {
      await supabase.from("organizations").delete().eq("id", org.id);
      return new Response(JSON.stringify({ error: `Failed to create user: ${authErr?.message}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create the profile
    const { error: profileErr } = await supabase.from("profiles").insert({
      id: authUser.user.id,
      organization_id: org.id,
      full_name: request.full_name,
      position: request.position,
      role: "admin",
      phone: phone,
    });

    if (profileErr) {
      await supabase.auth.admin.deleteUser(authUser.user.id);
      await supabase.from("organizations").delete().eq("id", org.id);
      return new Response(JSON.stringify({ error: "Failed to create profile" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create default settings for the org
    await supabase.from("settings").insert({
      id: Math.floor(Math.random() * 1000000) + 2,
      organization_id: org.id,
      payment_methods: ["cash", "card", "transfer"],
      group_levels: ["beginner", "intermediate", "advanced"],
      subjects: [],
    });

    // Update the registration request
    await supabase
      .from("registration_requests")
      .update({
        status: "approved",
        email,
        temp_password: tempPassword,
        organization_id: org.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", requestId);

    // Try to send SMS if provider is configured
    let smsSent = false;
    let smsError: string | null = null;
    const smsApiKey = Deno.env.get("SMS_API_KEY");
    const smsProvider = Deno.env.get("SMS_PROVIDER");

    if (smsApiKey && smsProvider) {
      try {
        const message = `Welcome to EduCenter! Your account is ready. Login phone: ${phone} Password: ${tempPassword}`;
        // Eskiz SMS API (Uzbekistan provider)
        if (smsProvider === "eskiz") {
          const tokenRes = await fetch("https://notify.eskiz.uz/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: Deno.env.get("SMS_EMAIL"), password: smsApiKey }),
          });
          const tokenData = await tokenRes.json();
          const smsToken = tokenData.data?.token;
          if (smsToken) {
            await fetch("https://notify.eskiz.uz/api/message/sms/send", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${smsToken}`,
              },
              body: JSON.stringify({
                mobile_phone: request.phone,
                message,
                from: "4546",
              }),
            });
            smsSent = true;
          }
        }
      } catch (e) {
        smsError = e.message;
      }
    }

    return new Response(JSON.stringify({
      success: true,
      organizationId: org.id,
      userId: authUser.user.id,
      smsSent,
      smsError,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
