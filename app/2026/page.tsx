import type { Metadata } from "next";

import { Wrapped } from "@/components/wrapped/Wrapped";
import frozen from "@/lib/wrapped/2026.json";
import type { WrappedData } from "@/lib/wrapped/types";

const title = "Zolva 2026, wrapped";
const description = "What Zolva's trading agents did in 2026: the trade of the year, the one to forget, and the agent that never traded at all.";
// Rendered by scripts/wrapped-card.mjs. Bump ?v= when it changes, so X and others refetch it.
const card = { url: "/img/wrapped-2026.png?v=1", width: 2400, height: 1260, alt: "Zolva 2026, wrapped: the year of Zolva's trading agents in four numbers" };

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/2026" },
  openGraph: { title, description, url: "/2026", type: "website", siteName: "Zolva", images: [card] },
  twitter: { card: "summary_large_image", site: "@zolva_agent", title, description, images: [card.url] },
};

/** Zolva's year in eight scenes, from numbers frozen by scripts/wrapped-2026.mts: no database read on a visit. */
export default function WrappedPage() {
  // JSON arrays are typed as number[][]; the script writes them as the pairs WrappedData asks for.
  return <Wrapped data={frozen as unknown as WrappedData} />;
}
