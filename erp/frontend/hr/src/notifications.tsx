"use client";
import clsx from "clsx";
import { Bell } from "lucide-react";
import { useEffect, useId } from "react";
import { useAct, useGet } from "@/lib/query";
import { useHr } from "./lib";

interface Notice { id: string; kind: string; title: string; body: string; readAt: string | null; createdAt: string }

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The signed-in person's notifications for this company. */
export function NotificationBell() {
  const { api } = useHr();
  const act = useAct();
  const id = useId();
  const list = useGet<{ unread: number; items: Notice[] }>(`${api}/notifications`);
  const { refetch } = list;
  useEffect(() => {
    const timer = setInterval(() => void refetch(), 60_000);
    return () => clearInterval(timer);
  }, [refetch]);
  const unread = list.data?.unread ?? 0;
  return (
    <>
      <button type="button" className="btn relative !px-2.5" popoverTarget={id} onClick={() => void refetch()}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
        <Bell size={15} />
        {unread > 0 && <span aria-hidden className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full px-1 text-[10px] font-bold" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}>{unread > 99 ? "99+" : unread}</span>}
      </button>
      <div id={id} popover="auto" className="card max-h-[70vh] w-[min(24rem,92vw)] overflow-y-auto p-3" style={{ position: "fixed", inset: "3.75rem 1rem auto auto", margin: 0 }}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <b>Notifications</b>
          {unread > 0 && <button type="button" className="link text-xs" onClick={() => void act(`${api}/notifications/read`, "POST")}>Mark all read</button>}
        </div>
        {list.error ? <p className="error" role="alert">{list.error.message}</p>
          : !list.data ? <p className="muted">Loading…</p>
          : !list.data.items.length ? <p className="muted">No new notifications.</p>
          : (
            <ul className="space-y-2">
              {list.data.items.map((n) => (
                <li key={n.id} className={clsx("border-b pb-2 last:border-0", n.readAt && "muted")} style={{ borderColor: "var(--line)" }}>
                  <p className={clsx(!n.readAt && "font-bold")}>{n.title}</p>
                  <p className="text-xs">{n.body}</p>
                  <p className="muted text-[11px]">{when.format(new Date(n.createdAt))}</p>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  );
}
