import type { Metadata } from "next";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { ChatPage } from "../../features/heart-chat/ChatPage";
import { NewChat } from "../../features/heart-chat/NewChat";

export const metadata: Metadata = {
  title: "Ask the Heart Assistant | CardioVanta",
  description: "Ask a question about the heart, its tests or CardioVanta, and read what the sources say.",
};

export default function Page() {
  return (
    <RouteTransition>
      <AppShell actions={<NewChat />}>
        <ChatPage />
      </AppShell>
    </RouteTransition>
  );
}
