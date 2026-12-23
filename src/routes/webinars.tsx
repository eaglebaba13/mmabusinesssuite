import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

const detectWebinarsTarget = createServerFn({ method: "GET" }).handler(async () => {
  const req = getRequest();
  const rawHost =
    req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const host = rawHost.split(":")[0].toLowerCase();
  if (host === "webinar.makemeartist.com" || host.startsWith("webinar.")) {
    return "/" as const;
  }
  return "/app/webinars" as const;
});

export const Route = createFileRoute("/webinars")({
  beforeLoad: async () => {
    const to = await detectWebinarsTarget();
    throw redirect({ to });
  },
});
