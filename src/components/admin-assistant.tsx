"use client";

import { io } from "next/cache";
import { use, useState } from "react";

import { Chat } from "@/components/chat";
import type { ChatMessage } from "@/lib/chat-message";

const NO_MESSAGES: ChatMessage[] = [];

// Never saved, so it stays out of the conversations on /chat.
export function AdminAssistant() {
  // Keeps the id below out of the prerendered page.
  use(io());
  const [id] = useState(() => crypto.randomUUID());

  return <Chat id={id} initialMessages={NO_MESSAGES} />;
}
