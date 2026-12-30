"use client";

import type { Announcement } from "@/types/domain";

import { useState, useEffect, useCallback } from "react";
import { fetchApi } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";
import { Bell, Info, AlertTriangle, CheckCircle } from "lucide-react";

export function AnnouncementsPanel() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const loadAnnouncements = useCallback(async () => {
    try {
      const data = await fetchApi("/communication/announcements");
      setAnnouncements(data || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadAnnouncements();
    }, 0);
    const unsubscribe = subscribeLiveSync(() => {
      void loadAnnouncements();
    });
    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [loadAnnouncements]);

  if (announcements.length === 0) return null;

  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold">
        <Bell aria-hidden="true" className="mr-2 inline size-4" /> Anuncios del campus ({announcements.length})
      </summary>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {announcements.map((announcement) => {
          let Icon = Info;
          let colorClass = "bg-primary/10 text-primary border-primary/20";
          
          if (announcement.type === 'warning') {
            Icon = AlertTriangle;
            colorClass = "bg-[var(--warning)] text-[var(--warning-foreground)] border-[var(--warning-foreground)]/20";
          } else if (announcement.type === 'success') {
            Icon = CheckCircle;
            colorClass = "bg-green-500/10 text-green-500 border-green-500/20";
          }

          return (
            <div key={announcement.id} className={`dashboard-panel flex gap-4 p-5 ${colorClass}`}>
              <div className="mt-1">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="break-words font-semibold text-foreground">{announcement.title}</h3>
                <p className="text-sm text-foreground/80 mt-1">{announcement.content}</p>
                <div className="mt-2 text-xs text-muted-foreground">
                  {new Date(announcement.createdAt).toLocaleDateString()} • Por {announcement.author?.firstName} {announcement.author?.lastName}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
}
