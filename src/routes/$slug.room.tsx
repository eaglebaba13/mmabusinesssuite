import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { LiveClassroomView } from "@/components/app/webinar/LiveClassroomView";

const assertWebinarHost = createServerFn({ method: "GET" }).handler(async () => {
  const req = getRequest();
  const rawHost =
    req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const host = rawHost.split(":")[0].toLowerCase();
  return host === "webinar.makemeartist.com" || host.startsWith("webinar.");
});

export const Route = createFileRoute("/$slug/room")({
  beforeLoad: async () => {
    const isWebinarHost = await assertWebinarHost();
    if (!isWebinarHost) throw notFound();
  },
  component: SubdomainRoomPage,
});

function SubdomainRoomPage() {
  const { slug } = Route.useParams();
  return <LiveClassroomView slug={slug} />;
}
