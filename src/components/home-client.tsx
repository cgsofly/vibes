"use client";

import dynamic from "next/dynamic";

const VibesMap = dynamic(() => import("@/components/vibes-map"), {
  ssr: false,
});

export default function HomeClient() {
  return (
    <main className="page-shell">
      <VibesMap />
    </main>
  );
}
