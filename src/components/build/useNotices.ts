"use client";
/** "Tell your relatives": which living relatives have been sent a personal link, and what they answered. */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DFamily } from "@/lib/family";
import { tellable, type NoticeState } from "@/lib/notice";
import type { ShareInfo } from "./useShare";

export interface NoticeItem { person_id: string; state: NoticeState; sent_at?: string; responded_at?: string }

export function useNotices(share: ShareInfo | null, qs: string, family: DFamily) {
  const [items, setItems] = useState<NoticeItem[]>([]);
  const treeId = share?.treeId;
  const load = useCallback(async () => {
    if (!treeId) { setItems([]); return; }
    try {
      const res = await fetch(`/api/trees/${treeId}/notices${qs ? `?${qs}` : ""}`, { cache: "no-store" });
      if (res.ok) setItems(((await res.json()) as { items: NoticeItem[] }).items);
    } catch { /* offline: keep what we have */ }
  }, [treeId, qs]);
  useEffect(() => {
    if (!treeId) return;
    const t = setTimeout(load, 3000);
    const i = setInterval(() => { if (document.visibilityState === "visible") load(); }, 120_000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, [treeId, load]);
  const state = useMemo(() => new Map(items.map((i) => [i.person_id, i])), [items]);
  /** living relatives, with what is known about each (an unsaved tree has no links yet: everyone is "none") */
  const people = useMemo(() => family.persons.filter(tellable).map((p) => ({ person: p, item: state.get(p.id) as NoticeItem | undefined, state: (state.get(p.id)?.state ?? "none") as NoticeState })), [family, state]);
  const toTell = people.filter((p) => p.state === "none").length;
  const make = useCallback(async (personId: string): Promise<{ path: string; by: string } | { error: string }> => {
    if (!treeId) return { error: "Please save your tree online first." };
    try {
      const res = await fetch(`/api/trees/${treeId}/notices`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ person_id: personId, ...(share?.token ? { k: share.token } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return { error: j.error ?? "Could not make the link. Please try again." };
      void load();
      return j as { path: string; by: string };
    } catch { return { error: "No connection right now. Please try again." }; }
  }, [treeId, share?.token, load]);
  return { people, toTell, reload: load, make, saved: !!treeId };
}
export type NoticesState = ReturnType<typeof useNotices>;
