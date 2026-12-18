import type { Metadata } from "next";

import { VoiceLine } from "@/components/voice-line";

export const metadata: Metadata = { title: "Voice" };

export default function VoicePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Voice</h1>
        <p className="text-muted-foreground">
          Describe a problem out loud and WorkBot files the request.
        </p>
      </div>
      <VoiceLine />
    </main>
  );
}
