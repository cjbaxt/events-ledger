"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchEvents, patchEventRating, fetchAllPersons, fetchAllEnsembles, eventTimestamp } from "@/lib/api";
import type { EventListItem } from "@/lib/types";
import EventTypeIcon from "./EventTypeIcon";
import { LANGUAGE_NONE } from "@/lib/languages";
import { PRE_YEAR } from "./Timeline";

const TYPE_LABELS: Record<string, string> = {
  comedy: "Comedy", theatre: "Theatre", exhibition: "Exhibition",
  music: "Music", circus: "Circus", cabaret: "Cabaret",
  ballet: "Ballet", classical: "Classical", opera: "Opera",
  dance: "Dance", other: "Other",
  spoken_word: "Spoken Word", screening: "Screening",
};

const PASTEL_COLORS = [
  "#e8d5d5", "#d5e0e8", "#d5e8d8", "#e8e0d5", "#ddd5e8",
  "#d5e8e4", "#e8ddd5", "#d5d8e8", "#e8d5e2", "#dce8d5",
  "#e8e8d5", "#d5e8e8", "#e2d5e8", "#d5e4e8", "#e8d8d5",
];

// Saturated per-type colors for the Over Time chart
const TYPE_COLORS: Record<string, string> = {
  ballet:      "#c97a88",
  cabaret:     "#c45c32",
  circus:      "#c94e4e",
  classical:   "#4a7abf",
  comedy:      "#d4a02a",
  dance:       "#c965a8",
  exhibition:  "#7a8c3a",
  music:       "#3a8cbf",
  opera:       "#7a4abf",
  other:       "#8c8c8c",
  screening:   "#4a5abf",
  spoken_word: "#2a9e8c",
  theatre:     "#9a4abf",
};

const SUBTYPE_COLORS: string[] = [
  "#a3a3a3", "#d4b896", "#9db8b8", "#b8a9c9", "#b8c9a9",
  "#c9b8a9", "#a9b8c9", "#c9a9b8", "#b8b8a3", "#a9c9c9",
  "#c9c9a9", "#b8a3a3", "#a3b8a9",
];

function strHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

const CONTEXT_ORDER = ["arena", "theatre", "studio", "intimate", "outdoor", "gallery"];
const CONTEXT_LABELS: Record<string, string> = {
  arena: "Arena (10,000+)", theatre: "Theatre (400–10,000)",
  studio: "Studio (100–400)", intimate: "Intimate (<100)",
  outdoor: "Outdoor", gallery: "Gallery / Exhibition",
};
const CONTEXT_DESCRIPTIONS: Record<string, string> = {
  arena: "10,000+ capacity — a 5★ here means it cut through the vastness.",
  theatre: "400–10,000 seats — a proper main stage. The benchmark for most live performances.",
  studio: "100–400 capacity — a studio or small hall. Rating reflects craft at close range.",
  intimate: "Under 100 people — a tiny room where everything lands directly.",
  outdoor: "Open air — weather, space, and crowd energy all factor in.",
  gallery: "Museum or exhibition — a different kind of encounter, not a live performance.",
};

const ALL_OVER_TIME_TYPES = [
  "ballet", "cabaret", "circus", "classical", "comedy", "dance",
  "exhibition", "music", "opera", "other", "screening", "spoken_word",
  "theatre",
];

function HalfStarPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const display = hovered ?? value ?? 0;
  return (
    <div className="flex items-center" onMouseLeave={() => setHovered(null)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const full = display >= star;
        const half = display >= star - 0.5 && display < star;
        return (
          <div key={star} className="relative select-none" style={{ width: "1.1em", height: "1.1em", fontSize: "16px" }}>
            <span className="absolute inset-0 pointer-events-none" style={{ color: "#d1d5db" }}>★</span>
            {(half || full) && <span className="absolute inset-0 overflow-hidden pointer-events-none" style={{ color: "#d97706", width: full ? "100%" : "50%" }}>★</span>}
            <span className="absolute inset-y-0 left-0 cursor-pointer" style={{ width: "50%" }} onMouseEnter={() => setHovered(star - 0.5)} onClick={() => onChange(value === star - 0.5 ? null : star - 0.5)} />
            <span className="absolute inset-y-0 right-0 cursor-pointer" style={{ width: "50%" }} onMouseEnter={() => setHovered(star)} onClick={() => onChange(value === star ? null : star)} />
          </div>
        );
      })}
    </div>
  );
}

function ContextHeading({ label, description }: { label: string; description?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-flex items-center gap-1">
      <span className="text-[9px] uppercase tracking-widest text-neutral-400">{label}</span>
      {description && <button className="text-neutral-300 hover:text-neutral-500 transition-colors leading-none" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onClick={() => setOpen((v) => !v)} style={{ fontSize: 10 }}>?</button>}
      {open && description && <div className="absolute bottom-full left-0 mb-1.5 w-52 bg-neutral-900 text-white text-[11px] leading-relaxed rounded px-2.5 py-2 z-50 pointer-events-none">{description}</div>}
    </div>
  );
}

function TypeDrillDown({ type, evts, subtype, onBack, onEventClick, onEntityClick, editorMode, onRatingChange }: {
  type: string; evts: EventListItem[]; subtype?: string; onBack: () => void;
  onEventClick: (id: string) => void; onEntityClick: (id: string, kind: "person" | "ensemble" | null, name?: string) => void;
  editorMode: boolean; onRatingChange: (id: string, rating: number | null) => void;
}) {
  const [groupByContext, setGroupByContext] = useState(false);
  const [groupBySubtype, setGroupBySubtype] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const filtered = subtype ? evts.filter((e) => e.subtype === subtype) : evts;
  const label = subtype ? `${TYPE_LABELS[type] ?? type} — ${subtype.replace(/_/g, " ")}` : TYPE_LABELS[type] ?? type;
  const handleRate = useCallback(async (id: string, v: number | null) => {
    setSaving(id);
    try { await patchEventRating(id, v); onRatingChange(id, v); } finally { setSaving(null); }
  }, [onRatingChange]);

  const showSubtypeInRow = !subtype && !groupBySubtype;

  function renderRow(e: EventListItem) {
    return (
      <div key={e.id} className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-neutral-50 transition-colors group">
        <span className="text-[10px] text-neutral-300 w-10 flex-shrink-0">{e.date.slice(0, 4)}</span>
        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <button onClick={() => onEventClick(e.id)} className="font-serif text-sm text-neutral-900 truncate text-left group-hover:underline underline-offset-2">{e.title}</button>
          {showSubtypeInRow && e.subtype && (
            <span className="text-[9px] text-neutral-300 truncate capitalize flex-shrink-0">{e.subtype.replace(/_/g, " ")}</span>
          )}
        </div>
        {editorMode ? (
          <div className={saving === e.id ? "opacity-40" : ""}><HalfStarPicker value={e.rating} onChange={(v) => handleRate(e.id, v)} /></div>
        ) : (
          e.rating ? <span className="text-[10px] text-neutral-400 flex-shrink-0">{e.rating}★</span> : <span className="text-[10px] text-neutral-200 flex-shrink-0 truncate max-w-[30%]">{e.venue_name}</span>
        )}
      </div>
    );
  }

  function renderGroup(groupEvts: EventListItem[], heading: string, description?: string) {
    const sorted = [...groupEvts].sort((a, b) => b.date.localeCompare(a.date));
    const rated = sorted.filter((e) => e.rating !== null).length;
    return (
      <div key={heading} className="mb-5">
        <div className="px-3 mb-1 flex items-center justify-between">
          <ContextHeading label={heading} description={description} />
          {editorMode && <span className="text-[9px] text-neutral-300">{rated}/{sorted.length}</span>}
        </div>
        {sorted.map(renderRow)}
      </div>
    );
  }

  let sections: Array<{ heading: string; evts: EventListItem[]; description?: string }> = [];
  if (groupByContext && groupBySubtype) {
    const map = new Map<string, EventListItem[]>();
    for (const e of filtered) { const k = `${e.subtype ?? "—"} · ${e.rating_context ?? "no context"}`; if (!map.has(k)) map.set(k, []); map.get(k)!.push(e); }
    sections = [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ heading: k, evts: v }));
  } else if (groupByContext) {
    const map = new Map<string, EventListItem[]>();
    for (const e of filtered) { const ctx = e.rating_context ?? "no context"; if (!map.has(ctx)) map.set(ctx, []); map.get(ctx)!.push(e); }
    sections = [...map.entries()].sort(([a], [b]) => (CONTEXT_ORDER.indexOf(a) === -1 ? 99 : CONTEXT_ORDER.indexOf(a)) - (CONTEXT_ORDER.indexOf(b) === -1 ? 99 : CONTEXT_ORDER.indexOf(b))).map(([k, v]) => ({ heading: CONTEXT_LABELS[k] ?? k, evts: v, description: CONTEXT_DESCRIPTIONS[k] }));
  } else if (groupBySubtype) {
    const map = new Map<string, EventListItem[]>();
    for (const e of filtered) { const sub = e.subtype ?? "—"; if (!map.has(sub)) map.set(sub, []); map.get(sub)!.push(e); }
    sections = [...map.entries()].sort(([a], [b]) => map.get(b)!.length - map.get(a)!.length).map(([k, v]) => ({ heading: k.replace(/_/g, " "), evts: v }));
  }

  const unGrouped = !groupByContext && !groupBySubtype;
  const ratedTotal = filtered.filter((e) => e.rating !== null).length;

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-700 transition-colors mb-5">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>Back
      </button>
      <div className="flex items-center gap-2 mb-4"><EventTypeIcon type={type} size={14} /><span className="font-serif text-xl text-neutral-900 capitalize">{label}</span><span className="text-sm text-neutral-300">{filtered.length}</span>{editorMode && <span className="text-xs text-neutral-300 ml-1">{ratedTotal} rated</span>}</div>
      {type === "spoken_word" && (
        <p className="mb-4 text-[10px] uppercase tracking-widest text-orange-300">Selected talks only — most academic seminars aren&apos;t logged.</p>
      )}
      <div className="flex items-center gap-3 mb-4">
        <span className="text-[9px] uppercase tracking-widest text-neutral-300">Group by</span>
        <label className="flex items-center gap-1 text-xs text-neutral-500 cursor-pointer"><input type="checkbox" className="rounded border-neutral-200" checked={groupByContext} onChange={(e) => setGroupByContext(e.target.checked)} />Context</label>
        {!subtype && <label className="flex items-center gap-1 text-xs text-neutral-500 cursor-pointer"><input type="checkbox" className="rounded border-neutral-200" checked={groupBySubtype} onChange={(e) => setGroupBySubtype(e.target.checked)} />Subtype</label>}
      </div>
      {unGrouped ? <div>{[...filtered].sort((a, b) => b.date.localeCompare(a.date)).map(renderRow)}</div> : sections.map((s) => renderGroup(s.evts, s.heading, s.description))}
    </div>
  );
}

function ByTypeTab({ events, onEventClick, onEntityClick, editorMode, onRatingChange, drill, onDrill }: {
  events: EventListItem[]; onEventClick: (id: string) => void;
  onEntityClick: (id: string, kind: "person" | "ensemble" | null) => void;
  editorMode: boolean; onRatingChange: (id: string, rating: number | null) => void;
  drill: { type: string; subtype?: string } | null;
  onDrill: (d: { type: string; subtype?: string } | null) => void;
}) {
  const [hovered, setHovered] = useState<{ type: string; subtype: string; count: number } | null>(null);
  const byType = new Map<string, EventListItem[]>();
  for (const e of events) { if (!byType.has(e.type)) byType.set(e.type, []); byType.get(e.type)!.push(e); }
  const SECONDARY = new Set(["exhibition", "screening"]);
  const primaryTypes = [...byType.entries()].filter(([t]) => !SECONDARY.has(t)).sort((a, b) => b[1].length - a[1].length);
  const secondaryTypes = [...byType.entries()].filter(([t]) => SECONDARY.has(t)).sort((a, b) => b[1].length - a[1].length);
  if (drill) {
    return <TypeDrillDown type={drill.type} evts={byType.get(drill.type) ?? []} subtype={drill.subtype} onBack={() => onDrill(null)} onEventClick={onEventClick} onEntityClick={onEntityClick} editorMode={editorMode} onRatingChange={onRatingChange} />;
  }
  function renderCard([type, evts]: [string, EventListItem[]]) {
    const entityCounts = new Map<string, { name: string; id: string; kind: "person" | "ensemble" | null; n: number }>();
    for (const e of evts) { if (e.primary_entity_name && e.primary_entity_id) { const prev = entityCounts.get(e.primary_entity_id); entityCounts.set(e.primary_entity_id, { name: e.primary_entity_name, id: e.primary_entity_id, kind: e.primary_entity_kind, n: (prev?.n ?? 0) + 1 }); } }
    const top = [...entityCounts.values()].sort((a, b) => b.n - a.n).find((e) => e.n > 1) ?? null;
    const subtypeCounts = new Map<string, number>();
    for (const e of evts) { const s = e.subtype ?? "other"; subtypeCounts.set(s, (subtypeCounts.get(s) ?? 0) + 1); }
    const subtypes = [...subtypeCounts.entries()].sort((a, b) => b[1] - a[1]);
    const rated = evts.filter((e) => e.rating !== null);
    const avgRating = rated.length > 0 ? rated.reduce((s, e) => s + e.rating!, 0) / rated.length : null;
    const lastSeenEvt = evts.reduce((best, e) => e.date > best.date ? e : best, evts[0]);
    const lastSeenEntity = lastSeenEvt?.primary_entity_name ?? null;
    const lastSeenEntityId = lastSeenEvt?.primary_entity_id ?? null;
    const lastSeenEntityKind = lastSeenEvt?.primary_entity_kind ?? null;
    return (
      <div key={type} onClick={() => onDrill({ type })} className="border border-neutral-100 rounded-xl p-3 flex flex-col gap-2 cursor-pointer hover:border-neutral-300 hover:shadow-sm transition-all">
        <div className="flex items-center gap-1.5 text-neutral-400"><EventTypeIcon type={type} size={12} /><span className="text-[10px] uppercase tracking-widest">{TYPE_LABELS[type] ?? type}</span></div>
        <div className="flex items-end gap-2"><span className="font-serif text-3xl text-neutral-900 leading-none">{evts.length}</span>{avgRating !== null && <span className="text-[10px] text-neutral-400 mb-0.5">{avgRating.toFixed(1)}★</span>}</div>
        {subtypes.length > 0 && (
          <div className="relative">
            <div className="flex h-3 rounded-full overflow-hidden gap-px">
              {subtypes.map(([sub, count], i) => (
                <button key={sub} style={{ width: `${(count / evts.length) * 100}%`, background: PASTEL_COLORS[(strHash(type) + i) % PASTEL_COLORS.length], filter: hovered?.type === type && hovered?.subtype === sub ? "brightness(0.9)" : "none" }} className="h-full focus:outline-none transition-all"
                  onMouseEnter={(e) => { e.stopPropagation(); setHovered({ type, subtype: sub, count }); }}
                  onMouseLeave={() => setHovered(null)}
                  onClick={(e) => { e.stopPropagation(); onDrill({ type, subtype: sub }); }} />
              ))}
            </div>
            {hovered?.type === type && <div className="absolute top-full mt-1.5 right-0 bg-neutral-900 text-white text-[10px] rounded-md px-2 py-1 whitespace-nowrap pointer-events-none z-10 capitalize">{hovered.subtype.replace(/_/g, " ")} · {hovered.count}</div>}
          </div>
        )}
        <div className="flex flex-col gap-1.5 mt-auto">
          {top && (
            <div>
              <div className="text-[9px] uppercase tracking-widest text-neutral-300 mb-0.5">Most seen</div>
              <button onClick={(e) => { e.stopPropagation(); onEntityClick(top.id, top.kind); }} className="text-xs text-neutral-600 font-serif leading-snug text-left hover:text-neutral-900 hover:underline underline-offset-2 transition-colors active:opacity-60 truncate block w-full">{top.name}{top.n > 1 && <span className="font-sans text-neutral-300 ml-1">×{top.n}</span>}</button>
            </div>
          )}
          {lastSeenEntity && (
            <div>
              <div className="text-[9px] uppercase tracking-widest text-neutral-300 mb-0.5">Last seen</div>
              <button onClick={(e) => { e.stopPropagation(); if (lastSeenEntityId) onEntityClick(lastSeenEntityId, lastSeenEntityKind); }} className="text-xs text-neutral-600 font-serif leading-snug text-left hover:text-neutral-900 hover:underline underline-offset-2 transition-colors active:opacity-60 truncate block w-full">{lastSeenEntity}</button>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-[10px] uppercase tracking-widest text-neutral-300 mb-2">Live performance arts</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{primaryTypes.map(renderCard)}</div>
      </div>
      {secondaryTypes.length > 0 && (
        <div>
          <hr className="border-neutral-100 mb-4" />
          <div className="text-[10px] uppercase tracking-widest text-neutral-300 mb-2">Non-live or non-performance</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{secondaryTypes.map(renderCard)}</div>
        </div>
      )}
    </div>
  );
}

function ArtistsTab({ events, onEntityClick }: { events: EventListItem[]; onEntityClick: (id: string, kind: "person" | "ensemble" | null, name?: string) => void }) {
  type ArtistEntry = { name: string; id: string; kind: "person" | "ensemble" | null; eventIds: Set<string>; types: Set<string> };
  const [ranked, setRanked] = useState<ArtistEntry[]>([]);

  useEffect(() => {
    const now = Date.now();

    // Build primary-entity counts from events list (each event contributes one unique ID)
    const counts = new Map<string, ArtistEntry>();
    for (const e of events) {
      if (e.primary_entity_name && e.primary_entity_id) {
        const prev = counts.get(e.primary_entity_id);
        if (prev) { prev.eventIds.add(e.id); prev.types.add(e.type); }
        else counts.set(e.primary_entity_id, { name: e.primary_entity_name, id: e.primary_entity_id, kind: e.primary_entity_kind, eventIds: new Set([e.id]), types: new Set([e.type]) });
      }
    }

    // Merge credit-linked persons and ensembles, counting unique events (not credit rows)
    Promise.all([
      fetch("/api/credits").then((r) => r.json()) as Promise<Array<{ event_id: string; person_id: string | null; ensemble_id: string | null }>>,
      fetchAllPersons(),
      fetchAllEnsembles(),
      fetchEvents(), // full cache — avoids missing older events outside the 500-event stats window
    ]).then(([credits, persons, ensembles, allEvents]) => {
      const pastEventIds = new Set(allEvents.filter((e) => eventTimestamp(e) <= now).map((e) => e.id));
      const eventTypeMap = new Map(allEvents.map((e) => [e.id, e.type]));
      const personMap = new Map(persons.map((p) => [p.id, p.name]));
      const ensembleMap = new Map(ensembles.map((e) => [e.id, e.name]));

      for (const c of credits) {
        if (!pastEventIds.has(c.event_id)) continue;
        const eventType = eventTypeMap.get(c.event_id) ?? "other";
        if (c.person_id) {
          const name = personMap.get(c.person_id);
          if (!name) continue;
          const prev = counts.get(c.person_id);
          if (prev) { prev.eventIds.add(c.event_id); prev.types.add(eventType); }
          else counts.set(c.person_id, { id: c.person_id, name, kind: "person", eventIds: new Set([c.event_id]), types: new Set([eventType]) });
        }
        if (c.ensemble_id) {
          const name = ensembleMap.get(c.ensemble_id);
          if (!name) continue;
          const prev = counts.get(c.ensemble_id);
          if (prev) { prev.eventIds.add(c.event_id); prev.types.add(eventType); }
          else counts.set(c.ensemble_id, { id: c.ensemble_id, name, kind: "ensemble", eventIds: new Set([c.event_id]), types: new Set([eventType]) });
        }
      }

      setRanked([...counts.values()].filter((a) => a.eventIds.size > 1).sort((a, b) => b.eventIds.size - a.eventIds.size));
    }).catch(() => {
      setRanked([...counts.values()].filter((a) => a.eventIds.size > 1).sort((a, b) => b.eventIds.size - a.eventIds.size));
    });
  }, [events]);

  if (!ranked.length) return <p className="text-sm text-neutral-400">No repeat artists yet.</p>;
  return (
    <div className="space-y-1">
      {ranked.map((a, i) => (
        <button key={a.id} onClick={() => onEntityClick(a.id, a.kind, a.name)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-neutral-50 active:bg-neutral-100 transition-colors text-left group">
          <span className="text-[10px] text-neutral-300 w-5 text-right flex-shrink-0">{i + 1}</span>
          <span className="flex-1 font-serif text-sm text-neutral-900 truncate group-hover:underline underline-offset-2">{a.name}</span>
          <span className="flex gap-1 flex-shrink-0">{[...a.types].map((t) => <EventTypeIcon key={t} type={t} size={12} />)}</span>
          <span className="text-xs text-neutral-400 flex-shrink-0 w-6 text-right">×{a.eventIds.size}</span>
        </button>
      ))}
    </div>
  );
}

function VenuesTab({ events, onVenueClick }: { events: EventListItem[]; onVenueClick: (id: string, name?: string) => void }) {
  type VenueEntry = { name: string; id: string; parentId: string | null; parentName: string | null; n: number; types: Set<string> };
  const counts = new Map<string, VenueEntry>();
  for (const e of events) {
    if (e.venue_name && e.venue_id) {
      const prev = counts.get(e.venue_id);
      if (prev) { prev.n++; prev.types.add(e.type); }
      else counts.set(e.venue_id, { name: e.venue_name, id: e.venue_id, parentId: e.venue_parent_id ?? null, parentName: e.venue_parent_name ?? null, n: 1, types: new Set([e.type]) });
    }
  }

  // Group by parent: venues with a parent get rolled up; standalone venues are their own group
  type Group = { id: string | null; name: string; total: number; types: Set<string>; children: VenueEntry[] };
  const groups = new Map<string, Group>();
  for (const v of counts.values()) {
    const groupKey = v.parentId ?? v.id;
    const groupName = v.parentName ?? v.name;
    const groupId = v.parentId ?? v.id;
    if (!groups.has(groupKey)) groups.set(groupKey, { id: groupId, name: groupName, total: 0, types: new Set(), children: [] });
    const g = groups.get(groupKey)!;
    g.total += v.n;
    v.types.forEach(t => g.types.add(t));
    if (v.parentId) g.children.push(v);
  }
  const ranked = [...groups.values()].filter(g => g.total > 1).sort((a, b) => b.total - a.total);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  if (!ranked.length) return <p className="text-sm text-neutral-400">No venues yet.</p>;
  return (
    <div className="space-y-1">
      {ranked.map((g, i) => {
        const key = g.id ?? g.name;
        const open = expanded.has(key);
        return (
          <div key={key}>
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-neutral-50 active:bg-neutral-100 transition-colors">
              <span className="text-[10px] text-neutral-300 w-5 text-right flex-shrink-0">{i + 1}</span>
              <span className="flex-1 text-sm min-w-0 flex items-start gap-1">
                <button onClick={() => onVenueClick(g.id!, g.name)} className="text-neutral-900 hover:underline underline-offset-2 text-left">{g.name}</button>
                {g.children.length > 0 && (
                  <button onClick={() => setExpanded(prev => { const s = new Set(prev); s.has(key) ? s.delete(key) : s.add(key); return s; })} className="text-neutral-300 hover:text-neutral-600 transition-colors flex-shrink-0 w-4">
                    <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}><path d="M2 3.5l3 3 3-3" /></svg>
                  </button>
                )}
              </span>
              <span className="flex gap-1 flex-shrink-0">{[...g.types].map((t) => <EventTypeIcon key={t} type={t} size={12} />)}</span>
              <span className="text-xs text-neutral-400 flex-shrink-0">×{g.total}</span>
            </div>
            {open && g.children.sort((a, b) => b.n - a.n).map((v) => {
              const baseName = v.parentName ? v.name.replace(`, ${v.parentName}`, "").trim() : v.name;
              return (
                <div key={v.id} className="flex items-center gap-3 px-3 py-1.5 rounded-xl hover:bg-neutral-50 transition-colors">
                  <span className="w-5 flex-shrink-0" />
                  <span className="flex-1 text-xs min-w-0 pl-3 border-l border-neutral-100">
                    <button onClick={() => onVenueClick(v.id, v.name)} className="text-neutral-500 hover:text-neutral-900 hover:underline underline-offset-2">{baseName}</button>
                  </span>
                  <span className="text-xs text-neutral-300 flex-shrink-0">×{v.n}</span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function StaticStars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-px">
      {[1, 2, 3, 4, 5].map((s) => {
        const full = rating >= s;
        const half = !full && rating >= s - 0.5;
        return (
          <span key={s} className="relative inline-block" style={{ fontSize: 11, width: "0.9em", lineHeight: 1 }}>
            <span style={{ color: "#d1d5db" }}>★</span>
            {(full || half) && (
              <span className="absolute inset-0 overflow-hidden" style={{ color: "#d97706", width: full ? "100%" : "50%" }}>★</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

type LangDim = "type" | "year" | "city";
const LANG_DIMS: { id: LangDim; label: string }[] = [{ id: "type", label: "By type" }, { id: "year", label: "By year" }, { id: "city", label: "By city" }];
const CITY_COLORS = ["#4a7abf", "#c45c32", "#2a9e8c", "#d4a02a", "#9a4abf", "#7a8c3a"];
const OTHER_COLOR = "#cfcfcf";

function LanguagesTab({ events, onLanguageClick }: { events: EventListItem[]; onLanguageClick: (language: string) => void }) {
  const [dim, setDim] = useState<LangDim>("type");
  const withLang = events.filter((e) => e.language?.length);
  const spoken = withLang.filter((e) => !e.language!.includes(LANGUAGE_NONE));
  const wordless = withLang.length - spoken.length;
  const notOnlyEnglish = spoken.filter((e) => e.language!.some((l) => l !== "English")).length;

  const byLang = new Map<string, EventListItem[]>();
  for (const e of spoken) for (const l of e.language!) byLang.set(l, [...(byLang.get(l) ?? []), e]);
  const rows = [...byLang.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  if (!rows.length) return <p className="text-sm text-neutral-400">No languages recorded yet.</p>;

  const topCities = [...spoken.reduce((m, e) => m.set(e.venue_city || "Unknown", (m.get(e.venue_city || "Unknown") ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]).slice(0, CITY_COLORS.length).map(([c]) => c);
  const keyOf = (e: EventListItem): string => {
    if (dim === "type") return e.type;
    if (dim === "year") return e.date.slice(0, 4) < String(PRE_YEAR) ? `<${PRE_YEAR}` : e.date.slice(0, 4);
    const city = e.venue_city || "Unknown";
    return topCities.includes(city) ? city : "Other";
  };
  const totals = new Map<string, number>();
  for (const e of spoken) totals.set(keyOf(e), (totals.get(keyOf(e)) ?? 0) + 1);
  const keys = [...totals.keys()].sort((a, b) => {
    if (dim === "year") return a.localeCompare(b);
    if (a === "Other") return 1;
    if (b === "Other") return -1;
    return totals.get(b)! - totals.get(a)!;
  });
  const colorOf = (k: string): string => {
    if (dim === "type") return TYPE_COLORS[k] ?? OTHER_COLOR;
    if (dim === "year") return `hsl(210, 55%, ${keys.length > 1 ? 82 - (keys.indexOf(k) / (keys.length - 1)) * 42 : 60}%)`;
    return k === "Other" ? OTHER_COLOR : CITY_COLORS[topCities.indexOf(k)] ?? OTHER_COLOR;
  };
  const labelOf = (k: string) => (dim === "type" ? TYPE_LABELS[k] ?? k : k);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-2">
        {[
          { n: rows.length, label: "Languages" },
          { n: notOnlyEnglish, label: "Not only English" },
          { n: wordless, label: "Language not a problem" },
        ].map((t) => (
          <div key={t.label} className="rounded-xl border border-neutral-100 px-3.5 py-3">
            <div className="font-serif text-2xl text-neutral-900">{t.n}</div>
            <div className="text-[9px] uppercase tracking-widest text-neutral-400 leading-snug">{t.label}</div>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <div className="flex gap-1.5">
          {LANG_DIMS.map((d) => (
            <button key={d.id} onClick={() => setDim(d.id)} className={`text-[10px] uppercase tracking-widest px-2.5 py-1 rounded-full border transition-colors ${dim === d.id ? "border-neutral-800 bg-neutral-900 text-white" : "border-neutral-200 text-neutral-500 hover:border-neutral-400"}`}>{d.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {keys.map((k) => (
            <span key={k} className="flex items-center gap-1 text-[10px] text-neutral-400"><span className="w-2 h-2 rounded-full" style={{ background: colorOf(k) }} />{labelOf(k)}</span>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        {rows.map(([lang, evts]) => {
          const counts = new Map<string, number>();
          for (const e of evts) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1);
          return (
            <div key={lang} className="px-3 py-2.5 rounded-xl hover:bg-neutral-50 transition-colors">
              <div className="flex items-baseline gap-3">
                <button onClick={() => onLanguageClick(lang)} className="flex-1 text-left text-sm text-neutral-900 hover:underline underline-offset-2">{lang}</button>
                <span className="text-xs text-neutral-400 flex-shrink-0">×{evts.length}</span>
              </div>
              <div className="mt-1.5 flex h-1.5 gap-px rounded-full overflow-hidden">
                {keys.filter((k) => counts.has(k)).map((k) => (
                  <div key={k} title={`${labelOf(k)}: ${counts.get(k)}`} style={{ width: `${(counts.get(k)! / evts.length) * 100}%`, background: colorOf(k) }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StandoutsTab({ events, onEventClick }: { events: EventListItem[]; onEventClick: (id: string) => void }) {
  const currentYear = new Date().getFullYear().toString();
  const fiveStarEvents = events.filter((e) => e.rating === 5);
  const availableYears = [...new Set(fiveStarEvents.map((e) => e.date.slice(0, 4)))].sort((a, b) => +b - +a);
  const [year, setYear] = useState<string>(availableYears.includes(currentYear) ? currentYear : (availableYears[0] ?? currentYear));

  const yearEvents = fiveStarEvents.filter((e) => e.date.startsWith(year)).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-5">
      <p className="text-[10px] uppercase tracking-widest text-neutral-400">Five-star shows</p>
      {availableYears.length > 1 && (
        <div className="flex gap-1.5 flex-wrap">
          {availableYears.map((y) => (
            <button key={y} onClick={() => setYear(y)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${y === year ? "border-neutral-900 text-neutral-900 bg-neutral-50" : "border-neutral-200 text-neutral-400 hover:text-neutral-600"}`}>
              {y}
            </button>
          ))}
        </div>
      )}
      {yearEvents.length === 0 ? (
        <p className="text-sm text-neutral-400">No 5-star events for {year}.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {yearEvents.map((e) => (
            <button key={e.id} onClick={() => onEventClick(e.id)}
              className="text-left rounded-xl border border-neutral-100 px-3.5 py-3 hover:border-neutral-300 hover:bg-neutral-50 transition-colors group space-y-1.5">
              <div className="flex items-center gap-1">
                <EventTypeIcon type={e.type} size={10} />
                <span className="text-[9px] uppercase tracking-widest text-neutral-300">
                  {TYPE_LABELS[e.type] ?? e.type}{e.subtype ? ` · ${e.subtype.replace(/_/g, " ")}` : ""}
                </span>
              </div>
              <div className="font-serif text-sm text-neutral-900 leading-snug line-clamp-2 group-hover:underline underline-offset-2">{e.title}</div>
              {e.primary_entity_name && (
                <div className="text-[11px] text-neutral-400 truncate">{e.primary_entity_name}</div>
              )}
              <div className="text-[10px] text-neutral-300 truncate">{e.venue_name} · {e.date.slice(5).replace("-", "/")}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function OverTimeTab({ events, onEventClick }: { events: EventListItem[]; onEventClick: (id: string) => void }) {
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set(["exhibition", "screening"]));
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingHidden, setPendingHidden] = useState<Set<string>>(new Set(["exhibition", "screening"]));
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<{ label: string; count: number; cx: number } | null>(null);
  const [ratingTip, setRatingTip] = useState<{ year: string; v: number; cx: number } | null>(null);
  const [priceTip, setPriceTip] = useState<{ year: string; v: number; cx: number } | null>(null);
  const [venueTip, setVenueTip] = useState<{ year: string; v: number; cx: number } | null>(null);

  function typeColor(type: string) { return TYPE_COLORS[type] ?? "#aaaaaa"; }

  // Fixed stack order (bottom → top)
  const STACK_ORDER = ["circus","comedy","music","theatre","dance","other","classical","ballet","cabaret","opera","spoken_word","exhibition","screening"];

  const presentTypes = new Set(events.map((e) => e.type));
  const filtered = events.filter((e) => !hiddenTypes.has(e.type));
  const activeTypes = ALL_OVER_TIME_TYPES.filter((t) => presentTypes.has(t) && !hiddenTypes.has(t));

  // year → type → count, and year → spend
  const byYear = new Map<string, Map<string, number>>();
  const spendByYear = new Map<string, number>();
  for (const e of filtered) {
    const y = e.date.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, new Map());
    byYear.get(y)!.set(e.type, (byYear.get(y)!.get(e.type) ?? 0) + 1);
    const price = e.price_paid ? parseFloat(e.price_paid) * (e.currency === "GBP" ? 1.19 : e.currency === "AUD" ? 0.58 : 1) : 0;
    spendByYear.set(y, (spendByYear.get(y) ?? 0) + price);
  }

  const ratingAcc = new Map<string, { sum: number; n: number }>();
  const priceAcc = new Map<string, { sum: number; n: number }>();
  for (const e of filtered) {
    const y = e.date.slice(0, 4);
    if (e.rating != null) {
      if (!ratingAcc.has(y)) ratingAcc.set(y, { sum: 0, n: 0 });
      const r = ratingAcc.get(y)!; r.sum += e.rating; r.n++;
    }
    if (e.price_paid) {
      const p2 = parseFloat(e.price_paid) * (e.currency === "GBP" ? 1.19 : e.currency === "AUD" ? 0.58 : 1);
      if (p2 > 0) {
        if (!priceAcc.has(y)) priceAcc.set(y, { sum: 0, n: 0 });
        const p = priceAcc.get(y)!; p.sum += p2; p.n++;
      }
    }
  }
  const yearAvgRating = (y: string) => { const r = ratingAcc.get(y); return (r && r.n > 0) ? r.sum / r.n : null; };
  const yearAvgPrice = (y: string) => { const p = priceAcc.get(y); return (p && p.n > 0) ? p.sum / p.n : null; };

  const years = [...byYear.keys()].sort(); // chronological left→right
  const maxCount = years.length > 0 ? Math.max(...years.map((y) => [...byYear.get(y)!.values()].reduce((a, b) => a + b, 0))) : 1;

  function openFilter() { setPendingHidden(new Set(hiddenTypes)); setFilterOpen(true); }
  function applyFilter() { setHiddenTypes(new Set(pendingHidden)); setFilterOpen(false); }
  function togglePending(type: string) { setPendingHidden((prev) => { const next = new Set(prev); next.has(type) ? next.delete(type) : next.add(type); return next; }); }

  const yearEvents = selectedYear
    ? [...filtered].filter((e) => e.date.startsWith(selectedYear)).sort((a, b) => b.date.localeCompare(a.date))
    : [];

  // SVG chart dimensions
  const SVG_W = 340, SVG_H = 190;
  const ML = 26, MR = 8, MT = 14, MB = 28;
  const CW = SVG_W - ML - MR, CH = SVG_H - MT - MB;
  const n = years.length;
  const gap = n > 0 ? CW / n : CW;
  const barW = Math.max(6, Math.min(28, gap * 0.68));

  // Grid lines at 25/50/75/100% of max
  const gridFracs = [0.25, 0.5, 0.75, 1.0];

  // Memory-gap separator: dotted line between 2024 and 2025
  const gap2025Idx = years.indexOf("2025");
  const showGapLine = gap2025Idx > 0;

  // Line chart dimensions (shared x-axis layout with bar chart)
  const SVG_LH = 90, MT_L = 8, MB_L = 28, CH_L = SVG_LH - MT_L - MB_L;
  const xCenter = (i: number) => ML + i * gap + gap / 2;

  const ratingPts = years.map((y, i) => {
    const v = yearAvgRating(y);
    if (v === null) return null;
    return { y, v, cx: xCenter(i), cy: MT_L + CH_L - (v / 5) * CH_L };
  });
  const ratingSegs = (() => {
    const segs: string[] = []; let cur = "";
    for (const pt of ratingPts) {
      if (pt) { cur += cur ? ` L ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}` : `M ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}`; }
      else if (cur) { segs.push(cur); cur = ""; }
    }
    if (cur) segs.push(cur);
    return segs;
  })();
  const hasRatingData = ratingPts.some(p => p !== null);

  const venuesByYear = new Map<string, Set<string>>();
  for (const e of filtered) {
    const y = e.date.slice(0, 4);
    if (e.venue_id) {
      const parentId = e.venue_parent_id ?? e.venue_id;
      if (!venuesByYear.has(y)) venuesByYear.set(y, new Set());
      venuesByYear.get(y)!.add(parentId);
    }
  }
  const venueYMax = years.length > 0 ? Math.max(1, Math.max(...years.map(y => venuesByYear.get(y)?.size ?? 0))) : 1;
  const venuePts = years.map((y, i) => {
    const v = venuesByYear.get(y)?.size ?? 0;
    if (v === 0) return null;
    return { y, v, cx: xCenter(i), cy: MT_L + CH_L - (v / venueYMax) * CH_L };
  });
  const venueSegs = (() => {
    const segs: string[] = []; let cur = "";
    for (const pt of venuePts) {
      if (pt) { cur += cur ? ` L ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}` : `M ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}`; }
      else if (cur) { segs.push(cur); cur = ""; }
    }
    if (cur) segs.push(cur);
    return segs;
  })();
  const hasVenueData = venuePts.some(p => p !== null);

  const allAvgPrices = years.map(y => yearAvgPrice(y)).filter(v => v !== null) as number[];
  const priceYMax = allAvgPrices.length > 0 ? Math.max(10, Math.ceil(Math.max(...allAvgPrices) / 10) * 10) : 10;
  const pricePts = years.map((y, i) => {
    const v = yearAvgPrice(y);
    if (v === null) return null;
    return { y, v, cx: xCenter(i), cy: MT_L + CH_L - (v / priceYMax) * CH_L };
  });
  const priceSegs = (() => {
    const segs: string[] = []; let cur = "";
    for (const pt of pricePts) {
      if (pt) { cur += cur ? ` L ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}` : `M ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}`; }
      else if (cur) { segs.push(cur); cur = ""; }
    }
    if (cur) segs.push(cur);
    return segs;
  })();
  const hasPriceData = pricePts.some(p => p !== null);

  return (
    <>
      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="text-[10px] uppercase tracking-widest text-neutral-400">Events per year</div>
            <button onClick={openFilter} className={`flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors ${hiddenTypes.size > 0 ? "text-neutral-400" : "text-neutral-300"}`}>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M1 3h10M3 6h6M5 9h2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></svg>
              {hiddenTypes.size > 0 ? `${activeTypes.length} types` : "All types"}
            </button>
          </div>

          {/* Stacked vertical bar chart */}
          <div className="relative select-none" onMouseLeave={() => setTooltip(null)}>
            <svg width="100%" viewBox={`0 0 ${SVG_W} ${SVG_H}`} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
              {/* Y gridlines */}
              {gridFracs.map((frac) => {
                const gridY = MT + CH - frac * CH;
                const label = Math.round(frac * maxCount);
                return (
                  <g key={frac}>
                    <line x1={ML} x2={ML + CW} y1={gridY} y2={gridY} stroke="#e8e7e0" strokeWidth={0.75} />
                    <text x={ML - 4} y={gridY + 3.5} textAnchor="end" fontSize={7} fill="#b8b6af" fontFamily="system-ui">{label}</text>
                  </g>
                );
              })}
              {/* Baseline */}
              <line x1={ML} x2={ML + CW} y1={MT + CH} y2={MT + CH} stroke="#d4d2cb" strokeWidth={1} />

              {/* Memory-gap dotted separator + annotation */}
              {showGapLine && (() => {
                const gapX = ML + gap2025Idx * gap;
                return (
                  <g key="gap-line">
                    <line x1={gapX} x2={gapX} y1={MT - 2} y2={MT + CH} stroke="#fed7aa" strokeWidth={1} strokeDasharray="3,2.5" />
                    <text x={gapX + 4} y={MT - 3} fontSize={6} fill="#fb923c" fontFamily="system-ui" letterSpacing="0.02em">▸ reliable era</text>
                  </g>
                );
              })()}

              {/* Bars */}
              {years.map((year, i) => {
                const typeMap = byYear.get(year)!;
                const total = [...typeMap.values()].reduce((a, b) => a + b, 0);
                const barX = ML + i * gap + (gap - barW) / 2;
                const isSelected = selectedYear === year;
                const isPre2025 = parseInt(year) < 2025;
                const alpha = isPre2025 ? 0.6 : 1;
                const barTopY = MT + CH - (total / maxCount) * CH;
                const hitW = Math.max(barW + 4, gap * 0.88);
                const hitX = ML + i * gap + (gap - hitW) / 2;

                // Build segments bottom-to-top, no gaps
                const segments: { type: string; cnt: number; y: number; h: number }[] = [];
                let stackTop = MT + CH;
                for (const t of STACK_ORDER) {
                  if (hiddenTypes.has(t)) continue;
                  const cnt = typeMap.get(t) ?? 0;
                  if (cnt <= 0) continue;
                  const segH = (cnt / maxCount) * CH;
                  stackTop -= segH;
                  segments.push({ type: t, cnt, y: stackTop, h: Math.max(1, segH) });
                }

                return (
                  <g key={year} onClick={() => setSelectedYear(isSelected ? null : year)} style={{ cursor: "pointer" }}>
                    {/* Invisible hit area */}
                    <rect x={hitX} y={MT} width={hitW} height={CH} fill="transparent" onMouseLeave={() => setTooltip(null)} />

                    {/* Stacked segments — per-segment hover */}
                    {segments.map(({ type, cnt, y, h }) => (
                      <rect
                        key={type}
                        x={barX} y={y} width={barW} height={h}
                        fill={typeColor(type)}
                        opacity={alpha}
                        rx={0} ry={0}
                        onMouseEnter={() => setTooltip({ label: type.replace(/_/g, " "), count: cnt, cx: barX + barW / 2 })}
                        onMouseLeave={() => setTooltip(null)}
                      />
                    ))}

                    {/* Selection ring */}
                    {isSelected && (
                      <rect
                        x={barX - 2} y={barTopY - 2}
                        width={barW + 4} height={(total / maxCount) * CH + 4}
                        fill="none" stroke="#737370" strokeWidth={1.5} rx={4} ry={4}
                      />
                    )}

                    {/* Count label above selected bar */}
                    {isSelected && (
                      <text x={barX + barW / 2} y={barTopY - 5} textAnchor="middle" fontSize={8} fill="#525250" fontFamily="system-ui">{total}</text>
                    )}

                    {/* Year label */}
                    <text
                      x={barX + barW / 2} y={SVG_H - MB + 13}
                      textAnchor="middle" fontSize={8} fontFamily="system-ui"
                      fill={isSelected ? "#3d3c3a" : isPre2025 ? "#c8c6bf" : "#9b9991"}
                    >{year.slice(2)}</text>
                  </g>
                );
              })}
            </svg>

            {/* Per-segment hover tooltip */}
            {tooltip && (
              <div
                className="absolute pointer-events-none z-20"
                style={{ left: `${(tooltip.cx / SVG_W) * 100}%`, top: "6px", transform: "translateX(-50%)" }}
              >
                <div className="bg-neutral-900 text-white rounded-lg px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap">
                  <span className="capitalize">{tooltip.label}</span>
                  <span className="text-neutral-400 ml-2">{tooltip.count}</span>
                </div>
              </div>
            )}
          </div>

          {/* Legend */}
          {years.length > 0 && activeTypes.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 mt-3">
              {activeTypes
                .filter((t) => years.some((y) => (byYear.get(y)?.get(t) ?? 0) > 0))
                .map((type) => (
                  <div key={type} className="flex items-center gap-1">
                    <div className="w-2 h-2 rounded-sm flex-shrink-0" style={{ background: typeColor(type) }} />
                    <span className="text-[9px] text-neutral-400 capitalize">{type.replace(/_/g, " ")}</span>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Average ticket price per year */}
        {hasPriceData && (
          <div>
            <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-3">Avg ticket price by year</div>
            <div className="relative select-none" onMouseLeave={() => setPriceTip(null)}>
              <svg width="100%" viewBox={`0 0 ${SVG_W} ${SVG_LH}`} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
                {[Math.round(priceYMax / 2), priceYMax].map(v => {
                  const gy = MT_L + CH_L - (v / priceYMax) * CH_L;
                  return (
                    <g key={v}>
                      <line x1={ML} x2={ML + CW} y1={gy} y2={gy} stroke="#e8e7e0" strokeWidth={0.75} />
                      <text x={ML - 4} y={gy + 3.5} textAnchor="end" fontSize={7} fill="#b8b6af" fontFamily="system-ui">€{v}</text>
                    </g>
                  );
                })}
                <line x1={ML} x2={ML + CW} y1={MT_L + CH_L} y2={MT_L + CH_L} stroke="#d4d2cb" strokeWidth={1} />
                {priceSegs.map((d, i) => <path key={i} d={d} fill="none" stroke="#2a9e8c" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />)}
                {pricePts.map((pt) => {
                  if (!pt) return null;
                  const isPre = parseInt(pt.y) < 2025;
                  return (
                    <g key={pt.y} onMouseEnter={() => setPriceTip({ year: pt.y, v: pt.v, cx: pt.cx })} onMouseLeave={() => setPriceTip(null)}>
                      <circle cx={pt.cx} cy={pt.cy} r={8} fill="transparent" />
                      <circle cx={pt.cx} cy={pt.cy} r={2.5} fill="#2a9e8c" opacity={isPre ? 0.5 : 1} />
                    </g>
                  );
                })}
                {years.map((y, i) => {
                  const isPre = parseInt(y) < 2025;
                  return <text key={y} x={xCenter(i)} y={SVG_LH - MB_L + 13} textAnchor="middle" fontSize={8} fontFamily="system-ui" fill={isPre ? "#c8c6bf" : "#9b9991"}>{y.slice(2)}</text>;
                })}
              </svg>
              {priceTip && (
                <div className="absolute pointer-events-none z-20" style={{ left: `${(priceTip.cx / SVG_W) * 100}%`, top: "6px", transform: "translateX(-50%)" }}>
                  <div className="bg-neutral-900 text-white rounded-lg px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap">
                    {priceTip.year} · €{Math.round(priceTip.v)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Average rating per year */}
        {hasRatingData && (
          <div>
            <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-3">Avg rating by year</div>
            <div className="relative select-none" onMouseLeave={() => setRatingTip(null)}>
              <svg width="100%" viewBox={`0 0 ${SVG_W} ${SVG_LH}`} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
                {[2, 3, 4].map(v => {
                  const gy = MT_L + CH_L - (v / 5) * CH_L;
                  return (
                    <g key={v}>
                      <line x1={ML} x2={ML + CW} y1={gy} y2={gy} stroke="#e8e7e0" strokeWidth={0.75} />
                      <text x={ML - 4} y={gy + 3.5} textAnchor="end" fontSize={7} fill="#b8b6af" fontFamily="system-ui">{v}★</text>
                    </g>
                  );
                })}
                <line x1={ML} x2={ML + CW} y1={MT_L + CH_L} y2={MT_L + CH_L} stroke="#d4d2cb" strokeWidth={1} />
                {ratingSegs.map((d, i) => <path key={i} d={d} fill="none" stroke="#c97a88" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />)}
                {ratingPts.map((pt) => {
                  if (!pt) return null;
                  const isPre = parseInt(pt.y) < 2025;
                  return (
                    <g key={pt.y} onMouseEnter={() => setRatingTip({ year: pt.y, v: pt.v, cx: pt.cx })} onMouseLeave={() => setRatingTip(null)}>
                      <circle cx={pt.cx} cy={pt.cy} r={8} fill="transparent" />
                      <circle cx={pt.cx} cy={pt.cy} r={2.5} fill="#c97a88" opacity={isPre ? 0.5 : 1} />
                    </g>
                  );
                })}
                {years.map((y, i) => {
                  const isPre = parseInt(y) < 2025;
                  return <text key={y} x={xCenter(i)} y={SVG_LH - MB_L + 13} textAnchor="middle" fontSize={8} fontFamily="system-ui" fill={isPre ? "#c8c6bf" : "#9b9991"}>{y.slice(2)}</text>;
                })}
              </svg>
              {ratingTip && (
                <div className="absolute pointer-events-none z-20" style={{ left: `${(ratingTip.cx / SVG_W) * 100}%`, top: "6px", transform: "translateX(-50%)" }}>
                  <div className="bg-neutral-900 text-white rounded-lg px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap">
                    {ratingTip.year} · {ratingTip.v.toFixed(1)}★
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Unique venues per year */}
        {hasVenueData && (
          <div>
            <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-3">Venues per year</div>
            <div className="relative select-none" onMouseLeave={() => setVenueTip(null)}>
              <svg width="100%" viewBox={`0 0 ${SVG_W} ${SVG_LH}`} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
                {[Math.round(venueYMax / 2), venueYMax].map(v => {
                  const gy = MT_L + CH_L - (v / venueYMax) * CH_L;
                  return (
                    <g key={v}>
                      <line x1={ML} x2={ML + CW} y1={gy} y2={gy} stroke="#e8e7e0" strokeWidth={0.75} />
                      <text x={ML - 4} y={gy + 3.5} textAnchor="end" fontSize={7} fill="#b8b6af" fontFamily="system-ui">{v}</text>
                    </g>
                  );
                })}
                <line x1={ML} x2={ML + CW} y1={MT_L + CH_L} y2={MT_L + CH_L} stroke="#d4d2cb" strokeWidth={1} />
                {venueSegs.map((d, i) => <path key={i} d={d} fill="none" stroke="#7a4abf" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />)}
                {venuePts.map((pt) => {
                  if (!pt) return null;
                  const isPre = parseInt(pt.y) < 2025;
                  return (
                    <g key={pt.y} onMouseEnter={() => setVenueTip({ year: pt.y, v: pt.v, cx: pt.cx })} onMouseLeave={() => setVenueTip(null)}>
                      <circle cx={pt.cx} cy={pt.cy} r={8} fill="transparent" />
                      <circle cx={pt.cx} cy={pt.cy} r={2.5} fill="#7a4abf" opacity={isPre ? 0.5 : 1} />
                    </g>
                  );
                })}
                {years.map((y, i) => {
                  const isPre = parseInt(y) < 2025;
                  return <text key={y} x={xCenter(i)} y={SVG_LH - MB_L + 13} textAnchor="middle" fontSize={8} fontFamily="system-ui" fill={isPre ? "#c8c6bf" : "#9b9991"}>{y.slice(2)}</text>;
                })}
              </svg>
              {venueTip && (
                <div className="absolute pointer-events-none z-20" style={{ left: `${(venueTip.cx / SVG_W) * 100}%`, top: "6px", transform: "translateX(-50%)" }}>
                  <div className="bg-neutral-900 text-white rounded-lg px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap">
                    {venueTip.year} · {venueTip.v} venue{venueTip.v !== 1 ? "s" : ""}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Selected year — event list */}
        {selectedYear && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="text-[10px] uppercase tracking-widest text-neutral-400">{selectedYear}</div>
              {(spendByYear.get(selectedYear) ?? 0) > 0 && (
                <div className="text-[10px] text-neutral-300">€{Math.round(spendByYear.get(selectedYear)!)}</div>
              )}
            </div>
            <div className="space-y-0.5">
              {yearEvents.map((e) => (
                <button key={e.id} onClick={() => onEventClick(e.id)} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-neutral-50 transition-colors text-left group">
                  <span className="text-[10px] text-neutral-300 w-10 flex-shrink-0">{e.date.slice(5, 7)}/{e.date.slice(8, 10)}</span>
                  <div className="w-2 h-2 rounded-sm flex-shrink-0" style={{ background: typeColor(e.type) }} />
                  <span className="flex-1 font-serif text-sm text-neutral-900 truncate group-hover:underline underline-offset-2">{e.title}</span>
                  {e.rating && <span className="text-[10px] text-neutral-300 flex-shrink-0">{e.rating}★</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Filter modal */}
      {filterOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end" onClick={() => setFilterOpen(false)}>
          <div className="bg-white rounded-t-2xl border-t border-neutral-200 px-5 pt-5 pb-8 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-serif text-lg text-neutral-900">Filter by type</h3>
              <button onClick={() => setFilterOpen(false)} className="text-neutral-400 hover:text-neutral-700 text-sm">✕</button>
            </div>
            <div className="space-y-1 mb-6">
              {ALL_OVER_TIME_TYPES.filter((t) => presentTypes.has(t)).map((type) => {
                const hidden = pendingHidden.has(type);
                return (
                  <button key={type} onClick={() => togglePending(type)} className="w-full flex items-center gap-3 py-2.5 px-3 rounded-xl hover:bg-neutral-50 transition-colors">
                    <div className={`w-4 h-4 rounded border flex-shrink-0 transition-colors ${hidden ? "border-neutral-200 bg-white" : "border-neutral-900 bg-neutral-900"}`}>
                      {!hidden && <svg viewBox="0 0 12 12" className="w-full h-full text-white" fill="none"><path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    </div>
                    <div className="w-2 h-2 rounded-sm flex-shrink-0" style={{ background: typeColor(type) }} />
                    <span className={`text-sm capitalize flex-1 text-left transition-colors ${hidden ? "text-neutral-300" : "text-neutral-700"}`}>{type.replace(/_/g, " ")}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-3">
              <button onClick={() => setPendingHidden(new Set())} className="flex-1 border border-neutral-200 text-neutral-600 text-sm rounded-xl py-3 hover:border-neutral-400 transition-colors">Show all</button>
              <button onClick={applyFilter} className="flex-1 bg-neutral-900 text-white text-sm rounded-xl py-3 hover:bg-neutral-700 transition-colors">Apply</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}


const TABS = ["By type", "Standouts", "Artists", "Venues", "Languages", "Over time"] as const;
type Tab = typeof TABS[number];

const TAB_SLUG: Record<Tab, string> = {
  "By type": "by-type", "Standouts": "standouts", "Artists": "artists", "Venues": "venues", "Languages": "languages", "Over time": "over-time",
};
const SLUG_TAB: Record<string, Tab> = Object.fromEntries(
  (Object.entries(TAB_SLUG) as [Tab, string][]).map(([t, s]) => [s, t])
);

export default function Stats({ onEventClick, onEntityClick, onVenueClick, onLanguageClick, refreshKey }: {
  onEventClick: (id: string) => void;
  onEntityClick: (id: string, kind: "person" | "ensemble" | null, name?: string) => void;
  onVenueClick: (id: string, name?: string) => void;
  onLanguageClick: (language: string) => void;
  refreshKey?: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [events, setEvents] = useState<EventListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const tab: Tab = SLUG_TAB[searchParams.get("tab") ?? ""] ?? "By type";
  const typeParam = searchParams.get("type");
  const subtypeParam = searchParams.get("subtype");
  const drill = typeParam ? { type: typeParam, subtype: subtypeParam ?? undefined } : null;

  function setTab(t: Tab) {
    router.push(`/stats?tab=${TAB_SLUG[t]}`);
  }
  function setDrill(d: { type: string; subtype?: string } | null) {
    if (!d) {
      router.push(`/stats?tab=by-type`);
    } else {
      const p = new URLSearchParams({ tab: "by-type", type: d.type });
      if (d.subtype) p.set("subtype", d.subtype);
      router.push(`/stats?${p}`);
    }
  }

  useEffect(() => {
    setLoading(true);
    const now = Date.now();
    fetchEvents({ limit: 500 }).then((evts) => setEvents(evts.filter((e) => eventTimestamp(e) <= now))).catch(() => {}).finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);
  const handleRatingChange = useCallback((id: string, rating: number | null) => { setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, rating } : e))); }, []);
  if (loading) return <div className="flex items-center justify-center h-32 text-neutral-300 text-xs uppercase tracking-widest">Loading…</div>;
  return (
    <div className="space-y-6">
      <div className="flex gap-1 border-b border-neutral-100">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-xs uppercase tracking-widest transition-colors border-b-2 -mb-px ${tab === t ? "border-neutral-900 text-neutral-900" : "border-transparent text-neutral-400 hover:text-neutral-600"}`}>{t}</button>)}
      </div>
      {tab === "By type" && <ByTypeTab events={events} onEventClick={onEventClick} onEntityClick={onEntityClick} editorMode={true} onRatingChange={handleRatingChange} drill={drill} onDrill={setDrill} />}
      {tab === "Standouts" && <StandoutsTab events={events} onEventClick={onEventClick} />}
      {tab === "Artists" && <ArtistsTab events={events} onEntityClick={onEntityClick} />}
      {tab === "Venues" && <VenuesTab events={events} onVenueClick={onVenueClick} />}
      {tab === "Languages" && <LanguagesTab events={events} onLanguageClick={onLanguageClick} />}
      {tab === "Over time" && <OverTimeTab events={events} onEventClick={onEventClick} />}
    </div>
  );
}
