import { createFileRoute } from "@tanstack/react-router";
import { LiveClassroomView } from "@/components/app/webinar/LiveClassroomView";

export const Route = createFileRoute("/webinar/$slug/room")({
  head: ({ params }) => ({
    meta: [{ title: `Live Classroom · ${params.slug} — MMA Webinar` }],
  }),
  component: WebinarRoomRoute,
});

function WebinarRoomRoute() {
  const { slug } = Route.useParams();
  return <LiveClassroomView slug={slug} />;
}
