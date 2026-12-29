import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { ChatPage } from "../../features/heart-chat/ChatPage";
import { ChatActions } from "../../features/heart-chat/ChatActions";

export const metadata: Metadata = {
  title: "Ask Maya | CardioVanta",
  description: "Ask Maya a question about the heart, its tests or CardioVanta. Read what the sources say while a living 3D heart shows you where.",
};

export default function Page() {
  return (
    <RouteTransition>
      <AppShell
        drawer
        brand={
          <Link href="/" className="hcp-brand" aria-label="CardioVanta home">
            <Image src="/brand/cardiovanta-horizontal-transparent.webp" alt="" width={640} height={192} loading="eager" />
          </Link>
        }
        actions={<ChatActions />}
      >
        <ChatPage />
      </AppShell>
    </RouteTransition>
  );
}
