import { createFileRoute } from "@tanstack/react-router";
import {
  getGoogleOAuthClient,
  requireWebinarModerator,
  signOAuthState,
  WebinarApiError,
} from "@/lib/webinar-server.server";

export const Route = createFileRoute("/api/google-drive/auth")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { userId } = await requireWebinarModerator(request);
          const reqUrl = new URL(request.url);
          const returnOrigin =
            reqUrl.searchParams.get("origin") || `${reqUrl.protocol}//${reqUrl.host}`;

          const oauth2 = getGoogleOAuthClient();
          const state = signOAuthState({ userId, returnOrigin, ts: Date.now() });
          const authUrl = oauth2.generateAuthUrl({
            access_type: "offline",
            prompt: "consent",
            scope: [
              "https://www.googleapis.com/auth/drive.file",
              "https://www.googleapis.com/auth/calendar.events",
              "https://www.googleapis.com/auth/userinfo.email",
            ],
            state,
          });

          return new Response(JSON.stringify({ url: authUrl }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "OAuth init failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
