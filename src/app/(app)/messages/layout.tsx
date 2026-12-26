"use client";
import { useParams } from "next/navigation";
import { ConversationList } from "@/components/messages/sidebar";
import { cn } from "@/lib/cn";
export default function Layout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  return <div className="flex h-full"><ConversationList className={cn(id && "hidden md:flex")} /><div className={cn("min-w-0 flex-1", id ? "flex" : "hidden md:flex")}>{children}</div></div>;
}
