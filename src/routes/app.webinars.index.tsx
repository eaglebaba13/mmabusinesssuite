import { createFileRoute } from "@tanstack/react-router";
import { WebinarHubDashboard } from "@/components/app/webinar/WebinarHubDashboard";

export const Route = createFileRoute("/app/webinars/")({
  head: () => ({ meta: [{ title: "Webinar Hub — MMA Suite" }] }),
  component: WebinarsIndex,
});

function WebinarsIndex() {
  return <WebinarHubDashboard mode="suite" />;
}
