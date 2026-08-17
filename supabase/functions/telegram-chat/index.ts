import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function orgTypeLabel(type: string): string {
  if (type === "course_center") return "Course Center";
  if (type === "private_school") return "Private School";
  if (type === "platform_admin") return "Platform Admin";
  return type || "N/A";
}

async function createNotification(
  supabase: ReturnType<typeof createClient>,
  threadId: string,
  replyText: string,
) {
  const { data: thread } = await supabase
    .from("chat_threads")
    .select("user_id, user_name, org_name")
    .eq("id", threadId)
    .maybeSingle();

  if (!thread?.user_id) return;

  const name = thread.user_name || thread.org_name || "Unknown";
  const preview = replyText.length > 80 ? replyText.substring(0, 80) + "..." : replyText;

  await supabase.from("notifications").insert({
    user_id: thread.user_id,
    type: "chat_reply",
    title: `Reply from ${name}`,
    body: preview,
    link: "chat",
  });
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

    const { data: settings } = await supabase
      .from("telegram_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    const botToken = settings?.bot_token;
    const groupChatId = settings?.group_chat_id;

    // Read the body ONCE, then decide what to do with it
    const rawBody = await req.text();
    let body: any = {};
    try {
      body = JSON.parse(rawBody);
    } catch {
      body = {};
    }

    // ─── TELEGRAM WEBHOOK: incoming messages from the group ──
    if (body.update_id !== undefined || body.message || body.edited_message) {
      const tgMsg = body.message || body.edited_message;
      if (tgMsg && tgMsg.text) {
        const text: string = tgMsg.text;
        const tgMsgId = tgMsg.message_id;
        const isReply = !!tgMsg.reply_to_message;

        // Case 1: explicit /reply <threadId> <text>
        if (text.startsWith("/reply ")) {
          const parts = text.substring(7).split(" ");
          const threadId = parts[0];
          const replyText = parts.slice(1).join(" ");

          if (threadId && replyText) {
            await supabase.from("chat_messages").insert({
              thread_id: threadId,
              sender: "staff",
              text: replyText,
              telegram_message_id: tgMsgId,
            });
            await supabase
              .from("chat_threads")
              .update({ last_message_at: new Date().toISOString() })
              .eq("id", threadId);
            await createNotification(supabase, threadId, replyText);
          }
        }
        // Case 2: staff replied to the bot's message in Telegram
        else if (isReply && tgMsg.reply_to_message?.message_id) {
          const repliedMsgId = tgMsg.reply_to_message.message_id;
          // Find the original bot message to get the thread
          const { data: origMsg } = await supabase
            .from("chat_messages")
            .select("thread_id")
            .eq("telegram_message_id", repliedMsgId)
            .maybeSingle();

          if (origMsg?.thread_id) {
            await supabase.from("chat_messages").insert({
              thread_id: origMsg.thread_id,
              sender: "staff",
              text,
              telegram_message_id: tgMsgId,
            });
            await supabase
              .from("chat_threads")
              .update({ last_message_at: new Date().toISOString() })
              .eq("id", origMsg.thread_id);
            await createNotification(supabase, origMsg.thread_id, text);
          }
        }
        // Case 3: regular message in the group (no command, no reply)
        // Associate with the most recently active open thread
        else if (!text.startsWith("/")) {
          const { data: recentThread } = await supabase
            .from("chat_threads")
            .select("id")
            .eq("status", "open")
            .order("last_message_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (recentThread) {
            await supabase.from("chat_messages").insert({
              thread_id: recentThread.id,
              sender: "staff",
              text,
              telegram_message_id: tgMsgId,
            });
            await supabase
              .from("chat_threads")
              .update({ last_message_at: new Date().toISOString() })
              .eq("id", recentThread.id);
            await createNotification(supabase, recentThread.id, text);
          }
        }
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ─── POST: Frontend actions ──
    if (req.method === "POST" && body.action) {
      const {
        action, threadId, visitorId, visitorName, visitorPhone,
        orgName, orgType, userRole, text,
      } = body;

      // Action: create_thread
      if (action === "create_thread") {
        const { data: thread, error } = await supabase
          .from("chat_threads")
          .insert({
            visitor_id: visitorId || crypto.randomUUID(),
            visitor_name: visitorName || null,
            visitor_phone: visitorPhone || null,
            user_id: visitorId || null,
            user_name: visitorName || null,
            user_role: userRole || null,
            org_name: orgName || null,
            org_type: orgType || null,
            status: "open",
          })
          .select()
          .single();

        if (error || !thread) {
          return new Response(JSON.stringify({ error: "Failed to create thread" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ thread }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Action: send_message
      if (action === "send_message" && threadId && text) {
        const { data: msg } = await supabase
          .from("chat_messages")
          .insert({
            thread_id: threadId,
            sender: "visitor",
            text,
          })
          .select()
          .single();

        await supabase
          .from("chat_threads")
          .update({ last_message_at: new Date().toISOString() })
          .eq("id", threadId);

        // Forward to Telegram
        if (botToken && groupChatId) {
          const { data: thread } = await supabase
            .from("chat_threads")
            .select("visitor_name, visitor_phone, org_name, org_type, user_name, user_role")
            .eq("id", threadId)
            .maybeSingle();

          const name = thread?.user_name || thread?.visitor_name || "Unknown";
          const org = thread?.org_name || "N/A";
          const typeLabel = orgTypeLabel(thread?.org_type || "");
          const role = thread?.user_role || "--";
          const phone = thread?.visitor_phone ? `\nPhone: ${thread.visitor_phone}` : "";

          const tgText =
            `*Organization:* ${org}\n` +
            `*Type:* ${typeLabel}\n` +
            `*Name:* ${name}\n` +
            `*Role:* ${role}${phone}\n` +
            `*Message:*\n${text}`;

          // Prefer replying to the last STAFF message in this thread (so the
          // visitor's new message threads under the staff reply). Fall back to
          // the last message of any sender with a telegram_message_id.
          let replyToId: number | null = null;

          const { data: lastStaffMsg } = await supabase
            .from("chat_messages")
            .select("telegram_message_id")
            .eq("thread_id", threadId)
            .eq("sender", "staff")
            .not("telegram_message_id", "is", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (lastStaffMsg?.telegram_message_id) {
            replyToId = lastStaffMsg.telegram_message_id;
          } else {
            const { data: lastAnyMsg } = await supabase
              .from("chat_messages")
              .select("telegram_message_id")
              .eq("thread_id", threadId)
              .not("telegram_message_id", "is", null)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (lastAnyMsg?.telegram_message_id) {
              replyToId = lastAnyMsg.telegram_message_id;
            }
          }

          const tgBody: Record<string, unknown> = {
            chat_id: groupChatId,
            text: tgText,
            parse_mode: "Markdown",
          };
          if (replyToId) {
            tgBody.reply_to_message_id = replyToId;
          }

          try {
            const tgRes = await fetch(
              `https://api.telegram.org/bot${botToken}/sendMessage`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(tgBody),
              },
            );
            const tgData = await tgRes.json();
            if (tgData.ok && tgData.result?.message_id && msg) {
              await supabase
                .from("chat_messages")
                .update({ telegram_message_id: tgData.result.message_id })
                .eq("id", msg.id);
            }
          } catch {
            // Telegram send failed — message is still saved
          }
        }

        return new Response(JSON.stringify({ ok: true, message: msg }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // ─── GET: Health check / webhook setup ──
    if (req.method === "GET") {
      const url = new URL(req.url);
      const setupWebhook = url.searchParams.get("setup_webhook");

      if (setupWebhook === "true" && botToken) {
        const functionUrl = `${url.origin}/functions/v1/telegram-chat`;
        const tgRes = await fetch(
          `https://api.telegram.org/bot${botToken}/setWebhook`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: functionUrl }),
          },
        );
        const tgData = await tgRes.json();
        return new Response(JSON.stringify({ ok: true, webhook: tgData }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({
        ok: true,
        telegram_configured: !!(botToken && groupChatId),
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
