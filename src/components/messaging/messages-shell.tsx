"use client";

import { usePathname } from "next/navigation";
import { ConversationList } from "@/components/messaging/conversation-list";
import { MessageCenterHub, type HubUnread } from "@/components/messaging/message-center-hub";
import { cn } from "@/utils";
import type { ChatListItem } from "@/services/chat-service";

export function MessagesShell({
  chats,
  currentUserId,
  unread,
  children,
}: {
  chats: ChatListItem[];
  currentUserId: string;
  unread: HubUnread;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isThreadOpen = pathname !== "/messages";

  return (
    <div className="messages-workspace flex min-w-0 overflow-hidden">
      <div
        className={cn(
          "w-full min-w-0 shrink-0 overflow-y-auto border-border lg:block lg:w-72 lg:border-r xl:w-80",
          isThreadOpen ? "hidden" : "block"
        )}
      >
        <MessageCenterHub unread={unread} />
        <div className="lg:min-h-0">
          <ConversationList chats={chats} currentUserId={currentUserId} />
        </div>
      </div>
      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto", !isThreadOpen && "hidden lg:block")}>{children}</div>
    </div>
  );
}
