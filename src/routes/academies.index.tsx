import { createFileRoute } from "@tanstack/react-router";
import { PartnerDirectoryView } from "@/components/marketing/PartnerDirectoryView";

export const Route = createFileRoute("/academies/")({
  head: () => ({
    meta: [
      { title: "Partner Beauty Academies — Make Me Artist" },
      { name: "description", content: "Explore authorized Make Me Artist partner academies and 10 luxury beauty courses." },
    ],
  }),
  component: AcademiesDirectoryPage,
});

function AcademiesDirectoryPage() {
  return <PartnerDirectoryView isMainHost={false} />;
}
