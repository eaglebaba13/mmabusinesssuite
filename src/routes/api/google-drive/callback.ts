import { createFileRoute } from "@tanstack/react-router";
import { oauth2 as googleOAuth2 } from "googleapis/build/src/apis/oauth2/index.js";
import {
  getGoogleOAuthClient,
  getSupabaseAdmin,
  SUITE_HOST,
  verifyOAuthState,
  WEBINAR_HOST,
} from "@/lib/webinar-server.server";

export const Route = createFileRoute("/api/google-drive/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const stateParam = url.searchParams.get("state");
        const oauthError = url.searchParams.get("error");

        const verified = stateParam ? verifyOAuthState(stateParam) : null;
        const safeOrigin =
          verified?.returnOrigin === WEBINAR_HOST ? WEBINAR_HOST : SUITE_HOST;
        const redirectTarget =
          safeOrigin === WEBINAR_HOST ? `${WEBINAR_HOST}/?integration=` : `${SUITE_HOST}/app/webinars?integration=`;

        if (oauthError || !code || !verified) {
          return Response.redirect(`${redirectTarget}google_error`, 302);
        }

        try {
          const oauth2 = getGoogleOAuthClient();
          const { tokens } = await oauth2.getToken(code);
          oauth2.setCredentials(tokens);

          let connectedEmail: string | null = null;
          try {
            const oauthInfo = googleOAuth2({ version: "v2", auth: oauth2 });
            const me = await oauthInfo.userinfo.get();
            connectedEmail = me.data.email ?? null;
          } catch {
            // email scope fallback
          }

          const admin = getSupabaseAdmin();
          const { data: existing } = await (admin as any)
            .from("webinar_global_integrations")
            .select("google_refresh_token, google_drive_folder_id")
            .eq("id", 1)
            .maybeSingle();

          const refreshToken = tokens.refresh_token || existing?.google_refresh_token || null;
          if (!refreshToken) {
            return Response.redirect(`${redirectTarget}google_missing_refresh_token`, 302);
          }

          await (admin as any)
            .from("webinar_global_integrations")
            .upsert({
              id: 1,
              google_drive_connected: true,
              google_connected_email: connectedEmail,
              google_refresh_token: refreshToken,
              google_drive_folder_id:
                existing?.google_drive_folder_id ||
                process.env.GOOGLE_DRIVE_WEBINAR_FOLDER_ID ||
                null,
              google_calendar_enabled: true,
            });

          return Response.redirect(`${redirectTarget}google_connected`, 302);
        } catch {
          return Response.redirect(`${redirectTarget}google_error`, 302);
        }
      },
    },
  },
});
