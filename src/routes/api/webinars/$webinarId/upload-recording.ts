import { createFileRoute } from "@tanstack/react-router";
import {
  postSlackAlert,
  requireWebinarModerator,
  shareWebinarRecording,
  uploadStreamToGoogleDrive,
  WebinarApiError,
  WEBINAR_HOST,
} from "@/lib/webinar-server.server";

export const Route = createFileRoute("/api/webinars/$webinarId/upload-recording")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        try {
          const { admin } = await requireWebinarModerator(request);
          const { data: webinar, error } = await admin
            .from("webinars")
            .select("*")
            .eq("id", params.webinarId)
            .maybeSingle();

          if (error || !webinar) {
            throw new WebinarApiError(404, "Webinar not found");
          }

          await admin
            .from("webinars")
            .update({ recording_status: "uploading" })
            .eq("id", webinar.id);

          const contentType = request.headers.get("content-type") ?? "";
          let driveFileId: string | null = null;
          let recordingUrl: string;

          if (contentType.includes("application/json")) {
            const body = await request.json().catch(() => null);
            const url = typeof body?.driveUrl === "string" ? body.driveUrl.trim() : "";
            if (!url || !/^https?:\/\//i.test(url)) {
              throw new WebinarApiError(400, "Valid recording URL required");
            }
            recordingUrl = url;
            const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
            driveFileId = match?.[1] ?? null;
          } else {
            const formData = await request.formData();
            const file = formData.get("file");
            if (!(file instanceof File) || file.size === 0) {
              throw new WebinarApiError(400, "Recording video file is required");
            }

            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const ext = file.type.includes("mp4") ? "mp4" : "webm";
            const timestamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
            const safeSlug = webinar.slug.replace(/[^a-z0-9-_]/gi, "-");
            const fileName = `MMA-${safeSlug}-${timestamp}.${ext}`;

            const uploaded = await uploadStreamToGoogleDrive({
              admin,
              fileName,
              mimeType: file.type || "video/webm",
              buffer,
              description: `MMA Business Suite recording for "${webinar.title}" (${WEBINAR_HOST}/${webinar.slug})`,
            });

            driveFileId = uploaded.fileId;
            recordingUrl = uploaded.webViewLink;
          }

          const nowIso = new Date().toISOString();
          const { data: updated, error: upErr } = await admin
            .from("webinars")
            .update({
              recording_status: "ready",
              recording_drive_file_id: driveFileId,
              recording_url: recordingUrl,
              recording_uploaded_at: nowIso,
            })
            .eq("id", webinar.id)
            .select("*")
            .single();

          if (upErr || !updated) {
            throw new WebinarApiError(500, "Failed to persist recording metadata");
          }

          await postSlackAlert(
            admin,
            updated,
            "recording_ready",
            `🎬 Recording uploaded to Google Drive for *${updated.title}*\nLink: ${recordingUrl}`,
          );

          let autoShareResult: unknown = null;
          if (updated.auto_share_recording) {
            const ch = (updated.share_channels as any) || {};
            autoShareResult = await shareWebinarRecording({
              admin,
              webinar: updated,
              audience: "all",
              channels: {
                email: ch.email !== false,
                whatsapp: ch.whatsapp !== false,
                telegram: ch.telegram !== false,
              },
            }).catch((e) => ({ error: e?.message ?? "Auto-share failed" }));
          }

          return new Response(
            JSON.stringify({
              ok: true,
              recording_drive_file_id: driveFileId,
              recording_url: recordingUrl,
              recording_status: "ready",
              auto_shared: Boolean(updated.auto_share_recording),
              auto_share_result: autoShareResult,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        } catch (err: any) {
          try {
            const admin = (await import("@/lib/webinar-server.server")).getSupabaseAdmin();
            await admin
              .from("webinars")
              .update({ recording_status: "failed" })
              .eq("id", params.webinarId);
          } catch {
            // ignore
          }
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "Recording upload failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
