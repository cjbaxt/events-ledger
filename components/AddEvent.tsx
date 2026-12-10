"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  createEvent, updateEvent, searchEntities, createEntity,
  fetchPaymentMethods, createPaymentMethod, saveClassicalProgramme, createMuseumVisit,
} from "@/lib/api";
import type { PaymentMethod, ProgrammeItemSave } from "@/lib/api";
import type { EventDetail } from "@/lib/types";
import EventTypeIcon from "./EventTypeIcon";
import { COMMON_LANGUAGES, LANGUAGE_NONE, LANGUAGE_NONE_LABEL, defaultLanguage } from "@/lib/languages";
import NobProgrammeFetcher from "./NobProgrammeFetcher";
import ConcertgebouwProgrammeFetcher from "./ConcertgebouwProgrammeFetcher";

type NamedRef = { id: string; name: string };
type LinkRow = { url: string; label: string; description: string };
type Step = "import" | "type" | "basic" | "details" | "take";
type PieceResult = { id: string; title: string; movement: string | null; catalogue_number: string | null; composer: NamedRef | null; composer_text: string | null };
type ProgrammeItemState = { piece_id: string | null; piece_title: string; composer: NamedRef | null; composer_text: string; soloists: NamedRef[]; notes: string };

const EVENT_TYPES = [
  "music", "classical", "opera", "ballet", "dance",
  "circus", "theatre", "cabaret", "comedy", "spoken_word",
  "exhibition", "screening", "other",
] as const;
type EventType = typeof EVENT_TYPES[number];

const TYPE_LABELS: Record<string, string> = {
  music: "Music", classical: "Classical", opera: "Opera", ballet: "Ballet",
  dance: "Dance", circus: "Circus", theatre: "Theatre", cabaret: "Cabaret",
  comedy: "Comedy", spoken_word: "Spoken Word",
  exhibition: "Exhibition", screening: "Screening", other: "Other",
};

const SUBTYPES: Record<string, string[]> = {
  music: ["gig", "festival", "choir", "comedy_music", "community", "open_mic", "residency", "other"],
  classical: ["orchestral", "chamber", "choir", "recital", "folk", "contemporary", "comedy_classical", "other"],
  opera: ["full_length", "contemporary", "opera", "operetta", "musical_theatre", "other"],
  ballet: ["full_length", "mixed_bill", "contemporary", "other"],
  dance: ["contemporary", "flamenco", "folk", "ballroom", "other"],
  circus: ["contemporary", "big_top", "clown", "traditional", "physical_theatre", "aerial", "street", "other"],
  theatre: ["play", "musical", "improv", "improv_musical", "panto", "physical_theatre", "puppet", "other"],
  cabaret: ["comedy", "burlesque", "drag", "cabaret", "variety", "magic", "other"],
  comedy: ["standup", "sketch", "double_act", "panel", "character", "musical_comedy", "variety", "other"],
  spoken_word: ["poetry", "slam", "reading", "storytelling", "lecture", "panel", "debate", "book_event", "podcast_recording", "science_comm", "interview", "other"],
  exhibition: ["art", "natural_history", "science_technology", "photography", "sculpture", "design", "history", "film", "anthropology", "fashion", "other"],
  screening: ["film", "live_broadcast", "archive_screening", "live_score", "documentary", "other"],
  other: ["street_circus", "street_magic", "street_music", "street", "immersive_experience", "escape_room", "game", "workshop", "tour", "ceremony", "installation", "other"],
};

const inputCls = "w-full border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-neutral-400";

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">{label}{required && <span className="text-red-400 ml-0.5">*</span>}</label>
      {children}
    </div>
  );
}

const CREATE_FIELDS: Record<string, Array<{ key: string; label: string; required?: boolean; options?: string[] }>> = {
  persons: [{ key: "name", label: "Name", required: true }],
  ensembles: [{ key: "name", label: "Name", required: true }],
  festivals: [{ key: "name", label: "Name (without year)", required: true }, { key: "edition", label: "Edition / year (e.g. 2026)" }],
  works: [{ key: "title", label: "Title", required: true }, { key: "type", label: "Type", required: true, options: ["opera", "ballet", "play", "film", "musical", "symphonic", "chamber", "song_cycle", "other"] }],
  productions: [{ key: "title", label: "Title", required: true }],
};

function VenueCreateForm({ initialName, onCreated, onCancel }: { initialName: string; onCreated: (v: NamedRef) => void; onCancel: () => void }) {
  const [name, setName] = useState(initialName);
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [parentQuery, setParentQuery] = useState("");
  const [parentResults, setParentResults] = useState<NamedRef[]>([]);
  const [parent, setParent] = useState<NamedRef | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (parentQuery.length < 2) { setParentResults([]); return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => { const items = await searchEntities("venues", parentQuery); setParentResults(items.map((i) => ({ id: i.id, name: i.name ?? "" }))); }, 280);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [parentQuery]);
  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    try { const res = await createEntity("venues", { name: name.trim(), city: city.trim() || null, country: country.trim() || null, parent_id: parent?.id ?? null }); onCreated({ id: res.id, name: res.name ?? name.trim() }); }
    catch (e) { alert(String(e)); }
    setSaving(false);
  }
  const iCls = "w-full border border-neutral-200 rounded px-2 py-1.5 text-xs text-neutral-800 focus:outline-none focus:border-neutral-400";
  return (
    <div className="border border-neutral-200 rounded-lg p-3 space-y-2 bg-neutral-50 mt-1" onMouseDown={(e) => e.stopPropagation()}>
      <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-1">New venue</div>
      <input autoFocus className={iCls} placeholder="Name *" value={name} onChange={(e) => setName(e.target.value)} />
      <input className={iCls} placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
      <select className={iCls} value={country} onChange={(e) => setCountry(e.target.value)}>
        <option value="">Country (optional)</option>
        <optgroup label="Europe">
          <option value="AT">Austria</option>
          <option value="BE">Belgium</option>
          <option value="HR">Croatia</option>
          <option value="CZ">Czechia</option>
          <option value="DK">Denmark</option>
          <option value="FI">Finland</option>
          <option value="FR">France</option>
          <option value="DE">Germany</option>
          <option value="GR">Greece</option>
          <option value="HU">Hungary</option>
          <option value="IE">Ireland</option>
          <option value="IT">Italy</option>
          <option value="LU">Luxembourg</option>
          <option value="MT">Malta</option>
          <option value="NL">Netherlands</option>
          <option value="NO">Norway</option>
          <option value="PL">Poland</option>
          <option value="PT">Portugal</option>
          <option value="RO">Romania</option>
          <option value="SK">Slovakia</option>
          <option value="SI">Slovenia</option>
          <option value="ES">Spain</option>
          <option value="SE">Sweden</option>
          <option value="CH">Switzerland</option>
          <option value="GB">United Kingdom</option>
        </optgroup>
        <optgroup label="Americas">
          <option value="AR">Argentina</option>
          <option value="BR">Brazil</option>
          <option value="CA">Canada</option>
          <option value="MX">Mexico</option>
          <option value="US">United States</option>
        </optgroup>
        <optgroup label="Asia Pacific">
          <option value="AU">Australia</option>
          <option value="CN">China</option>
          <option value="HK">Hong Kong</option>
          <option value="IN">India</option>
          <option value="JP">Japan</option>
          <option value="KR">South Korea</option>
          <option value="NZ">New Zealand</option>
          <option value="SG">Singapore</option>
        </optgroup>
        <optgroup label="Middle East &amp; Africa">
          <option value="EG">Egypt</option>
          <option value="IL">Israel</option>
          <option value="MA">Morocco</option>
          <option value="ZA">South Africa</option>
          <option value="AE">United Arab Emirates</option>
        </optgroup>
      </select>
      <div className="relative">
        {parent ? (
          <div className="flex items-center gap-2 bg-white border border-neutral-200 rounded px-2 py-1.5"><span className="text-xs text-neutral-700 flex-1">↳ {parent.name}</span><button type="button" onClick={() => setParent(null)} className="text-neutral-300 hover:text-neutral-500 text-xs">✕</button></div>
        ) : (
          <>
            <input className={iCls} placeholder="Parent venue (optional)" value={parentQuery} onChange={(e) => setParentQuery(e.target.value)} />
            {parentResults.length > 0 && <div className="absolute z-30 top-full mt-0.5 w-full bg-white border border-neutral-200 rounded shadow-sm overflow-hidden">{parentResults.map((r) => <button key={r.id} type="button" onMouseDown={() => { setParent(r); setParentQuery(""); setParentResults([]); }} className="w-full text-left px-2 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50">{r.name}</button>)}</div>}
          </>
        )}
      </div>
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={save} disabled={saving || !name.trim()} className="px-3 py-1 text-xs bg-neutral-900 text-white rounded hover:bg-neutral-700 disabled:opacity-40">{saving ? "Saving…" : "Create"}</button>
        <button type="button" onClick={onCancel} className="px-3 py-1 text-xs text-neutral-400 hover:text-neutral-600">Cancel</button>
      </div>
    </div>
  );
}

function SimpleCreateForm({ endpoint, initialName, fields, onCreated, onCancel }: {
  endpoint: string; initialName: string; fields: Array<{ key: string; label: string; required?: boolean; options?: string[] }>;
  onCreated: (v: NamedRef) => void; onCancel: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => { const init: Record<string, string> = {}; fields.forEach((f) => { init[f.key] = f.key === fields[0].key ? initialName : ""; }); return init; });
  const [saving, setSaving] = useState(false);
  const nameKey = fields[0].key;
  const iCls = "w-full border border-neutral-200 rounded px-2 py-1.5 text-xs text-neutral-800 focus:outline-none focus:border-neutral-400";
  async function save() {
    if (!values[nameKey]?.trim()) return;
    setSaving(true);
    try { const payload: Record<string, unknown> = {}; fields.forEach((f) => { if (values[f.key]?.trim()) payload[f.key] = values[f.key].trim(); }); const res = await createEntity(endpoint, payload); onCreated({ id: res.id, name: res.name ?? res.title ?? values[nameKey] }); }
    catch (e) { alert(String(e)); }
    setSaving(false);
  }
  return (
    <div className="border border-neutral-200 rounded-lg p-3 space-y-2 bg-neutral-50 mt-1" onMouseDown={(e) => e.stopPropagation()}>
      <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-1">New {endpoint.replace(/_/g, " ").replace(/s$/, "")}</div>
      {fields.map((f, i) => f.options ? (
        <select key={f.key} className={iCls} value={values[f.key]} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}><option value="">{f.label}{f.required ? " *" : " (optional)"}</option>{f.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
      ) : (
        <input key={f.key} autoFocus={i === 0} className={iCls} placeholder={`${f.label}${f.required ? " *" : ""}`} value={values[f.key]} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
      ))}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={save} disabled={saving || !values[nameKey]?.trim()} className="px-3 py-1 text-xs bg-neutral-900 text-white rounded hover:bg-neutral-700 disabled:opacity-40">{saving ? "Saving…" : "Create"}</button>
        <button type="button" onClick={onCancel} className="px-3 py-1 text-xs text-neutral-400 hover:text-neutral-600">Cancel</button>
      </div>
    </div>
  );
}

function SearchCombo({ label, endpoint, value, onChange, optional = true, displayFn, allowCreate = true, initialQuery = "", showOnFocus = false }: {
  label: string; endpoint: string; value: NamedRef | null; onChange: (v: NamedRef | null) => void;
  optional?: boolean; displayFn?: (item: Record<string, unknown>) => string; allowCreate?: boolean; initialQuery?: string; showOnFocus?: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<NamedRef[]>([]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onClickOutside(e: MouseEvent) { if (ref.current && e.composedPath().includes(ref.current)) return; setOpen(false); setCreating(false); }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);
  const minLen = showOnFocus ? 0 : 2;
  useEffect(() => {
    if (query.length < minLen) { setResults([]); setOpen(false); return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const items = await searchEntities(endpoint, query);
      setResults(items.map((i) => ({ id: i.id, name: displayFn ? displayFn(i as Record<string, unknown>) : (i.name ?? i.title ?? String(i.id)) })));
      setOpen(items.length > 0 || allowCreate);
    }, 280);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query, endpoint, displayFn, minLen]);
  const canCreate = allowCreate && (endpoint in CREATE_FIELDS || endpoint === "venues");
  function handleCreated(v: NamedRef) { onChange(v); setQuery(""); setOpen(false); setCreating(false); }
  if (value) {
    return (
      <div>
        <label className="block text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">{label}{!optional && <span className="text-red-400 ml-0.5">*</span>}</label>
        <div className="flex items-center gap-2 bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2"><span className="text-sm text-neutral-800 flex-1">{value.name}</span><button onClick={() => onChange(null)} className="text-neutral-300 hover:text-neutral-600 text-xs">✕</button></div>
      </div>
    );
  }
  return (
    <div ref={ref}>
      <label className="block text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">{label}{!optional && <span className="text-red-400 ml-0.5">*</span>}</label>
      <div className="relative">
        <input type="text" value={query} onChange={(e) => { setQuery(e.target.value); setCreating(false); }} placeholder={`Search ${label.toLowerCase()}…`} className="w-full border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-neutral-400"
          onFocus={() => { if (showOnFocus && query.length < 2) { searchEntities(endpoint, query).then((items) => { setResults(items.map((i) => ({ id: i.id, name: displayFn ? displayFn(i as Record<string, unknown>) : (i.name ?? i.title ?? String(i.id)) }))); setOpen(items.length > 0); }); } }} />
        {open && (results.length > 0 || canCreate) && !creating && (
          <div className="absolute z-20 top-full mt-1 w-full bg-white border border-neutral-200 rounded-lg shadow-sm overflow-hidden">
            {results.map((r) => <button key={r.id} type="button" onMouseDown={() => { onChange(r); setQuery(""); setOpen(false); }} className="w-full text-left px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 border-b border-neutral-100 last:border-0">{r.name}</button>)}
            {canCreate && <button type="button" onMouseDown={() => { setCreating(true); setOpen(false); }} className="w-full text-left px-3 py-2 text-xs text-neutral-400 hover:bg-neutral-50 border-t border-neutral-100">+ Create "{query}"</button>}
          </div>
        )}
      </div>
      {creating && (endpoint === "venues" ? <VenueCreateForm initialName={query} onCreated={handleCreated} onCancel={() => setCreating(false)} /> : <SimpleCreateForm endpoint={endpoint} initialName={query} fields={CREATE_FIELDS[endpoint] ?? [{ key: "name", label: "Name", required: true }]} onCreated={handleCreated} onCancel={() => setCreating(false)} />)}
    </div>
  );
}


const OTHER = "__other__";

function SubtypeSelect({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(false);
  const listed = options.includes(value) ? options : value ? [value, ...options] : options;
  return (
    <div className="space-y-2">
      <select className={inputCls} value={custom ? OTHER : value} onChange={(e) => { if (e.target.value === OTHER) { setCustom(true); onChange(""); } else { setCustom(false); onChange(e.target.value); } }}>
        <option value="">Select a subtype…</option>
        {listed.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {custom && <input autoFocus className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type a subtype" />}
    </div>
  );
}

function LanguagePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState(false);
  const label = (l: string) => (l === LANGUAGE_NONE ? LANGUAGE_NONE_LABEL : l);
  const add = (l: string) => onChange(l === LANGUAGE_NONE ? [LANGUAGE_NONE] : [...value.filter((x) => x !== LANGUAGE_NONE), l]);
  const choices = [LANGUAGE_NONE, ...COMMON_LANGUAGES].filter((l) => !value.includes(l));
  return (
    <div className="space-y-2">
      <select className={inputCls} value="" onChange={(e) => { if (e.target.value === OTHER) setCustom(true); else if (e.target.value) add(e.target.value); }}>
        <option value="">{value.length ? "Add another language…" : "Select a language…"}</option>
        {choices.map((l) => <option key={l} value={l}>{label(l)}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {custom && <input autoFocus className={inputCls} placeholder="Type a language and press Enter" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = e.currentTarget.value.trim(); if (v && !value.includes(v)) add(v); setCustom(false); } }} onBlur={() => setCustom(false)} />}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((l) => (
            <span key={l} className="inline-flex items-center gap-1 text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-md pl-2 pr-1 py-0.5">
              {label(l)}
              <button type="button" aria-label={`Remove ${label(l)}`} onClick={() => onChange(value.filter((x) => x !== l))} className="text-neutral-400 hover:text-neutral-800 px-1">×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function StarPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const displayed = hover ?? value ?? 0;
  return (
    <div className="flex gap-1" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((s) => (
        <button key={s} type="button" onMouseMove={(e) => { const rect = e.currentTarget.getBoundingClientRect(); setHover(e.clientX - rect.left < rect.width / 2 ? s - 0.5 : s); }} onClick={() => { const next = hover ?? null; onChange(next === value ? null : next); }} className="text-xl leading-none">
          <span className={displayed >= s ? "text-neutral-800" : displayed >= s - 0.5 ? "text-neutral-400" : "text-neutral-200"}>★</span>
        </button>
      ))}
      {value && <span className="text-xs text-neutral-400 ml-1 self-center">{value}</span>}
    </div>
  );
}

type CreditRow = { role: string; person: NamedRef | null; ensemble: NamedRef | null; note?: string | null; is_main?: boolean; useEnsemble?: boolean };
type Ext = Record<string, unknown>;

function CreditsEditor({ credits, set }: { credits: CreditRow[]; set: (v: CreditRow[]) => void }) {
  return (
    <div className="space-y-2">
      {credits.map((c, i) => {
        const isEnsemble = !!c.ensemble || !!c.useEnsemble;
        return (
          <div key={i} className="flex items-center gap-2">
            <button type="button" title="Set as primary" onClick={() => set(credits.map((r, j) => ({ ...r, is_main: j === i ? !c.is_main : false })))} className={`text-base flex-shrink-0 transition-colors ${c.is_main ? "text-neutral-800" : "text-neutral-200 hover:text-neutral-400"}`}>★</button>
            <input className="border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-neutral-400 w-36 flex-shrink-0" placeholder="Role" value={c.role} onChange={(e) => { const next = [...credits]; next[i] = { ...c, role: e.target.value }; set(next); }} />
            {c.role === "Actor" && (
              <input className="border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-neutral-400 w-36 flex-shrink-0" placeholder="Character name" value={c.note ?? ""} onChange={(e) => { const next = [...credits]; next[i] = { ...c, note: e.target.value || null }; set(next); }} />
            )}
            <button type="button" onClick={() => { const next = [...credits]; next[i] = { ...c, person: null, ensemble: null, useEnsemble: !isEnsemble }; set(next); }} className={`text-[10px] px-2 py-1 rounded border flex-shrink-0 transition-colors ${isEnsemble ? "border-neutral-400 bg-neutral-100 text-neutral-700" : "border-neutral-200 text-neutral-400 hover:border-neutral-400"}`}>{isEnsemble ? "Company" : "Person"}</button>
            <div className="flex-1">
              {isEnsemble
                ? <SearchCombo label="" endpoint="ensembles" value={c.ensemble} onChange={(v) => { const next = [...credits]; next[i] = { ...c, ensemble: v, person: null }; set(next); }} />
                : <SearchCombo label="" endpoint="persons" value={c.person} onChange={(v) => { const next = [...credits]; next[i] = { ...c, person: v, ensemble: null }; set(next); }} />}
            </div>
            <button type="button" onClick={() => set(credits.filter((_, j) => j !== i))} className="text-neutral-300 hover:text-red-400 text-xs flex-shrink-0">✕</button>
          </div>
        );
      })}
      <button type="button" className="text-xs text-neutral-400 hover:text-neutral-700 border border-dashed border-neutral-200 rounded-lg px-3 py-2 w-full" onClick={() => set([...credits, { role: "", person: null, ensemble: null }])}>+ Add credit</button>
    </div>
  );
}

function TmdbFetcher({ onFetch }: { onFetch: (data: { title: string; overview: string; director_name: string | null; director_ref: NamedRef | null; year: string | null; tmdb_url: string }) => void }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ title: string; director_name: string | null; director_ref: NamedRef | null } | null>(null);
  async function fetch_() {
    if (!url.trim()) return;
    setLoading(true); setErr(""); setResult(null);
    try {
      const res = await fetch(`/api/tmdb?url=${encodeURIComponent(url.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      let director_ref: NamedRef | null = null;
      if (data.director_name) {
        const hits = await searchEntities("persons", data.director_name);
        if (hits.length === 1) director_ref = { id: hits[0].id, name: hits[0].name ?? data.director_name };
        else {
          const exact = hits.find((h) => (h.name ?? "").toLowerCase() === data.director_name.toLowerCase());
          if (exact) director_ref = { id: exact.id, name: exact.name ?? data.director_name };
        }
      }
      setResult({ title: data.title, director_name: data.director_name, director_ref });
      onFetch({ ...data, director_ref });
    } catch (e: unknown) { setErr(e instanceof Error ? e.message : "Failed"); }
    setLoading(false);
  }
  return (
    <div className="space-y-2 pb-1">
      <label className="block text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">Import from TMDb</label>
      <div className="flex gap-2">
        <input className={`${inputCls} flex-1`} placeholder="https://www.themoviedb.org/movie/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" onClick={fetch_} disabled={!url.trim() || loading} className="px-3 py-2 text-xs bg-neutral-900 text-white rounded-lg hover:bg-neutral-700 disabled:opacity-40 flex-shrink-0">{loading ? "…" : "Fetch"}</button>
      </div>
      {err && <p className="text-xs text-red-400">{err}</p>}
      {result && (
        <div className="text-xs text-neutral-400 space-y-0.5">
          <p>Title: <span className="text-neutral-700">{result.title || "—"}</span></p>
          {result.director_name && (
            <p>Director: <span className="text-neutral-700">{result.director_name}</span>
              {result.director_ref ? <span className="text-green-600 ml-1">✓ matched</span> : <span className="text-amber-500 ml-1">— not in DB yet, fill in details step</span>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function SetlistFetcher({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  const [url, setUrl] = useState((ext.setlist_fm_url as string) ?? "");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  async function fetch_() {
    if (!url.trim()) return;
    setLoading(true); setErr("");
    try {
      const res = await fetch(`/api/setlist?url=${encodeURIComponent(url.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      set("setlist_fm_url", url.trim());
      set("setlist", data);
    } catch (e: unknown) { setErr(e instanceof Error ? e.message : "Failed"); }
    setLoading(false);
  }
  const songs = (ext.setlist as string[]) ?? [];
  return (
    <div className="space-y-2">
      <label className="block text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">Setlist.fm</label>
      <div className="flex gap-2">
        <input className={`${inputCls} flex-1`} placeholder="https://www.setlist.fm/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" onClick={fetch_} disabled={!url.trim() || loading} className="px-3 py-2 text-xs bg-neutral-900 text-white rounded-lg hover:bg-neutral-700 disabled:opacity-40 flex-shrink-0">{loading ? "…" : "Fetch"}</button>
      </div>
      {err && <p className="text-xs text-red-400">{err}</p>}
      {songs.length > 0 && <p className="text-xs text-neutral-400">{songs.length} songs imported</p>}
    </div>
  );
}

function MusicFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Tour name"><input className={inputCls} value={(ext.tour_name as string) ?? ""} onChange={(e) => set("tour_name", e.target.value)} /></Field>
    <SetlistFetcher ext={ext} set={set} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function pieceLabel(p: PieceResult): string {
  const composer = p.composer?.name ?? p.composer_text ?? null;
  return composer ? `${p.title} (${composer})` : p.title;
}

function MusicalPiecePicker({ value, onChange }: {
  value: { id: string | null; title: string; composer: NamedRef | null; composer_text: string } | null;
  onChange: (v: { id: string | null; title: string; composer: NamedRef | null; composer_text: string } | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PieceResult[]>([]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newComposer, setNewComposer] = useState<NamedRef | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function search(q: string) {
    clearTimeout(t.current);
    if (!q.trim()) { setResults([]); return; }
    t.current = setTimeout(async () => {
      const data = await searchEntities("musical_pieces", q, 8);
      setResults(data as unknown as PieceResult[]);
    }, 200);
  }

  function startCreate(q: string) {
    setCreating(true);
    setNewTitle(q);
    setNewComposer(null);
    setOpen(false);
  }

  function confirmCreate() {
    if (!newTitle.trim()) return;
    onChange({ id: null, title: newTitle.trim(), composer: newComposer, composer_text: "" });
    setCreating(false);
    setQuery("");
  }

  if (value) {
    const label = value.id
      ? `${value.title}`
      : `${value.title}${value.composer ? ` (${value.composer.name})` : ""}`;
    const sub = value.id ? (value.composer?.name ?? "") : "new";
    return (
      <div className="flex items-center gap-2 bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2">
        <div className="flex-1 min-w-0">
          <div className="text-sm text-neutral-800 truncate">{label}</div>
          {sub && <div className="text-xs text-neutral-400">{sub}</div>}
        </div>
        <button type="button" onClick={() => onChange(null)} className="text-neutral-300 hover:text-neutral-600 text-xs flex-shrink-0">✕</button>
      </div>
    );
  }

  if (creating) {
    return (
      <div className="space-y-2 border border-neutral-200 rounded-lg p-3">
        <div className="text-[10px] uppercase tracking-widest text-neutral-400">New piece</div>
        <input className={inputCls} placeholder="Title (e.g. Symphony No. 6)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} autoFocus />
        <SearchCombo label="Composer" endpoint="persons" optional value={newComposer} onChange={setNewComposer} displayFn={(i) => (i.name as string) ?? ""} />
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={confirmCreate} disabled={!newTitle.trim()} className="px-3 py-1 text-xs bg-neutral-900 text-white rounded hover:bg-neutral-700 disabled:opacity-40">Add</button>
          <button type="button" onClick={() => setCreating(false)} className="px-3 py-1 text-xs text-neutral-400 hover:text-neutral-600">Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        className={inputCls}
        placeholder="Search pieces…"
        value={query}
        onChange={(e) => { setQuery(e.target.value); search(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && (results.length > 0 || query.trim()) && (
        <div className="absolute z-30 top-full mt-0.5 w-full bg-white border border-neutral-200 rounded shadow-sm overflow-hidden">
          {results.map((r) => (
            <button key={r.id} type="button" onMouseDown={() => { onChange({ id: r.id, title: pieceLabel(r), composer: r.composer, composer_text: r.composer_text ?? "" }); setQuery(""); setOpen(false); }}
              className="w-full text-left px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 border-b border-neutral-100 last:border-0">
              <div>{r.title}</div>
              {(r.composer?.name ?? r.composer_text) && <div className="text-xs text-neutral-400">{r.composer?.name ?? r.composer_text}</div>}
            </button>
          ))}
          {query.trim() && (
            <button type="button" onMouseDown={() => startCreate(query.trim())}
              className="w-full text-left px-3 py-2 text-xs text-neutral-400 hover:bg-neutral-50 border-t border-neutral-100">
              + Create &ldquo;{query.trim()}&rdquo;
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SoloistsPicker({ soloists, set }: { soloists: NamedRef[]; set: (v: NamedRef[]) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NamedRef[]>([]);
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function search(q: string) {
    clearTimeout(t.current);
    if (!q.trim()) { setResults([]); return; }
    t.current = setTimeout(async () => {
      const data = await searchEntities("persons", q, 6);
      setResults(data as unknown as NamedRef[]);
    }, 200);
  }

  return (
    <div className="space-y-1">
      {soloists.map((s) => (
        <div key={s.id} className="flex items-center gap-2 text-xs text-neutral-700 bg-neutral-50 border border-neutral-100 rounded px-2 py-1">
          <span className="flex-1">{s.name}</span>
          <button type="button" onClick={() => set(soloists.filter((x) => x.id !== s.id))} className="text-neutral-300 hover:text-red-400">✕</button>
        </div>
      ))}
      <div className="relative">
        <input className={`${inputCls} text-xs py-1`} placeholder="Add soloist…" value={query}
          onChange={(e) => { setQuery(e.target.value); search(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)} />
        {open && results.length > 0 && (
          <div className="absolute z-30 top-full mt-0.5 w-full bg-white border border-neutral-200 rounded shadow-sm overflow-hidden">
            {results.filter((r) => !soloists.some((s) => s.id === r.id)).map((r) => (
              <button key={r.id} type="button" onMouseDown={() => { set([...soloists, r]); setQuery(""); setOpen(false); }}
                className="w-full text-left px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 border-b border-neutral-100 last:border-0">{r.name}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function emptyProgrammeItem(): ProgrammeItemState {
  return { piece_id: null, piece_title: "", composer: null, composer_text: "", soloists: [], notes: "" };
}

function ClassicalProgrammeEditor({ items, set }: { items: ProgrammeItemState[]; set: (v: ProgrammeItemState[]) => void }) {
  const dragIndex = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  function update(i: number, patch: Partial<ProgrammeItemState>) {
    const next = [...items];
    next[i] = { ...next[i], ...patch };
    set(next);
  }

  function handleDrop(targetIndex: number) {
    const from = dragIndex.current;
    if (from === null || from === targetIndex) { setDragOver(null); return; }
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(targetIndex, 0, moved);
    set(next);
    dragIndex.current = null;
    setDragOver(null);
  }

  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-2">Programme</div>
      <div className="space-y-3">
        {items.map((item, i) => (
          <div key={i}
            draggable
            onDragStart={() => { dragIndex.current = i; }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(i); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={() => handleDrop(i)}
            onDragEnd={() => { dragIndex.current = null; setDragOver(null); }}
            className={`border rounded-lg p-3 space-y-2.5 transition-colors ${dragOver === i ? "border-neutral-400 bg-neutral-50" : "border-neutral-100"}`}>
            <div className="flex items-center gap-2">
              <span className="text-neutral-200 cursor-grab active:cursor-grabbing flex-shrink-0 select-none" style={{ fontSize: 14, letterSpacing: "-1px" }}>⠿</span>
              <div className="flex-1 min-w-0">
                <MusicalPiecePicker
                  value={item.piece_id !== null || item.piece_title ? { id: item.piece_id, title: item.piece_title, composer: item.composer, composer_text: item.composer_text } : null}
                  onChange={(v) => update(i, v ? { piece_id: v.id, piece_title: v.title, composer: v.composer, composer_text: v.composer_text } : emptyProgrammeItem())}
                />
              </div>
              <button type="button" onClick={() => set(items.filter((_, j) => j !== i))} className="text-neutral-200 hover:text-red-400 text-xs flex-shrink-0">✕</button>
            </div>
            <div className="pl-6">
              <div className="text-[10px] uppercase tracking-widest text-neutral-400 mb-1">Soloists</div>
              <SoloistsPicker soloists={item.soloists} set={(v) => update(i, { soloists: v })} />
            </div>
            <div className="pl-6">
              <input className={`${inputCls} text-xs py-1`} placeholder="Notes (optional)" value={item.notes}
                onChange={(e) => update(i, { notes: e.target.value })} />
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => set([...items, emptyProgrammeItem()])}
        className="mt-2 text-xs text-neutral-400 hover:text-neutral-700 border border-dashed border-neutral-200 rounded-lg px-3 py-2 w-full">
        + Add piece
      </button>
    </div>
  );
}

function ClassicalFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <ClassicalProgrammeEditor items={(ext.programme as ProgrammeItemState[]) ?? []} set={(v) => set("programme", v)} />
    <Field label="Notes on performance"><textarea className={`${inputCls} resize-y`} rows={3} value={(ext.notes_on_performance as string) ?? ""} onChange={(e) => set("notes_on_performance", e.target.value || null)} /></Field>
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function OperaFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <SearchCombo label="Production" endpoint="productions" value={ext.production as NamedRef | null} onChange={(v) => set("production", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <Field label="Libretto language"><input className={inputCls} placeholder="e.g. Italian" value={(ext.libretto_language as string) ?? ""} onChange={(e) => set("libretto_language", e.target.value)} /></Field>
    <Field label="Surtitle languages"><input className={inputCls} placeholder="e.g. English, Dutch" value={(ext.surtitles_languages as string) ?? ""} onChange={(e) => set("surtitles_languages", e.target.value)} /></Field>
    <ClassicalProgrammeEditor items={(ext.programme as ProgrammeItemState[]) ?? []} set={(v) => set("programme", v)} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function BalletFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work (if single)" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <ClassicalProgrammeEditor items={(ext.programme as ProgrammeItemState[]) ?? []} set={(v) => set("programme", v)} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function DanceFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function CircusFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function TheatreFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <SearchCombo label="Production" endpoint="productions" value={ext.production as NamedRef | null} onChange={(v) => set("production", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function CabaretFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Tour name"><input className={inputCls} value={(ext.tour_name as string) ?? ""} onChange={(e) => set("tour_name", e.target.value)} /></Field>
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function ComedyFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Tour name"><input className={inputCls} value={(ext.tour_name as string) ?? ""} onChange={(e) => set("tour_name", e.target.value)} /></Field>
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function SpokenWordFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Topic"><input className={inputCls} value={(ext.topic as string) ?? ""} onChange={(e) => set("topic", e.target.value)} /></Field>
    <Field label="Host organisation"><input className={inputCls} value={(ext.host_organisation as string) ?? ""} onChange={(e) => set("host_organisation", e.target.value)} /></Field>
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function ExhibitionFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Exhibition title"><input className={inputCls} value={(ext.exhibition_title as string) ?? ""} onChange={(e) => set("exhibition_title", e.target.value)} /></Field>
    <Field label="Period"><input className={inputCls} placeholder="e.g. 1880–1920" value={(ext.period as string) ?? ""} onChange={(e) => set("period", e.target.value)} /></Field>
    <Field label="Medium"><input className={inputCls} placeholder="e.g. oil on canvas" value={(ext.medium as string) ?? ""} onChange={(e) => set("medium", e.target.value)} /></Field>
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function ScreeningFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <SearchCombo label="Work / Film" endpoint="works" value={ext.work as NamedRef | null} onChange={(v) => set("work", v)} displayFn={(i) => (i.title as string) ?? ""} />
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}
function OtherFields({ ext, set }: { ext: Ext; set: (k: string, v: unknown) => void }) {
  return <div className="space-y-4">
    <Field label="Credits"><CreditsEditor credits={(ext.credits as CreditRow[]) ?? []} set={(v) => set("credits", v)} /></Field>
  </div>;
}

const EXTENSION_FIELDS: Record<string, React.ComponentType<{ ext: Ext; set: (k: string, v: unknown) => void }>> = {
  music: MusicFields, classical: ClassicalFields, opera: OperaFields, ballet: BalletFields,
  dance: DanceFields, circus: CircusFields, theatre: TheatreFields, cabaret: CabaretFields,
  comedy: ComedyFields, spoken_word: SpokenWordFields,
  exhibition: ExhibitionFields, screening: ScreeningFields, other: OtherFields,
};

const FRINGE_KEYWORDS = ["fringe", "amsterdam", "prague"];
function isFringeEvent(festivalName: string | null | undefined): boolean {
  if (!festivalName) return false;
  return FRINGE_KEYWORDS.some((k) => festivalName.toLowerCase().includes(k));
}
function addHoursToTime(timeStr: string, hours: number): string {
  const [h, m] = timeStr.split(":").map(Number);
  const totalMins = h * 60 + m + hours * 60;
  return `${String(Math.floor(totalMins / 60) % 24).padStart(2, "0")}:${String(totalMins % 60).padStart(2, "0")}`;
}

function buildPayload(type: string, base: Record<string, unknown>, ext: Ext): Record<string, unknown> {
  const id = (v: NamedRef | null | undefined) => v?.id ?? null;
  const payload: Record<string, unknown> = {
    type,
    venue_id: (base.venue as NamedRef | null)?.id, title: base.title, date: base.date, time: base.time || null, end_time: base.end_time || null,
    price_paid: base.price_paid || null, currency: base.currency || "EUR",
    festival_id: (base.festival as NamedRef | null)?.id ?? null,
    visit_id: (base.visit as NamedRef | null)?.id ?? null,
    payment_method_id: (base.payment_method as PaymentMethod | null)?.id ?? null,
    notes: base.notes || null, rating: base.rating ?? null, rating_context: base.rating_context || null,
    review: base.review || null, data_completeness: base.data_completeness || null,
    language: (base.language as string[] | undefined)?.length ? base.language : null,
    full_description: base.full_description || null, ai_summary: base.ai_summary || null,
    description_source_url: base.description_source_url || null, subtype: base.subtype || null,
    links: (base.links as LinkRow[] | undefined)?.filter((l) => l.url).map((l) => ({ url: l.url, ...(l.label ? { label: l.label } : {}), ...(l.description ? { description: l.description } : {}) })) ?? null,
  };
  const creditsPayload = (ext.credits as CreditRow[] | undefined)?.filter((c) => c.role && (c.person || c.ensemble)).map((c, i) => ({ role: c.role, person_id: c.person?.id ?? null, ensemble_id: c.ensemble?.id ?? null, sort_order: i, note: c.note ?? null, is_main: c.is_main ?? false })) ?? null;
  if (type === "music") Object.assign(payload, { tour_name: ext.tour_name || null, credits: creditsPayload });
  else if (type === "classical") Object.assign(payload, { notes_on_performance: ext.notes_on_performance || null, credits: creditsPayload });
  else if (type === "opera") { const surtitles = (ext.surtitles_languages as string) ? (ext.surtitles_languages as string).split(",").map((s) => s.trim()).filter(Boolean) : null; Object.assign(payload, { work_id: id(ext.work as NamedRef), production_id: id(ext.production as NamedRef), libretto_language: ext.libretto_language || null, surtitles_languages: surtitles, credits: creditsPayload }); }
  else if (type === "ballet") Object.assign(payload, { work_id: id(ext.work as NamedRef), credits: creditsPayload });
  else if (type === "dance") Object.assign(payload, { work_id: id(ext.work as NamedRef), credits: creditsPayload });
  else if (type === "circus") Object.assign(payload, { work_id: id(ext.work as NamedRef), credits: creditsPayload });
  else if (type === "theatre") Object.assign(payload, { work_id: id(ext.work as NamedRef), production_id: id(ext.production as NamedRef), credits: creditsPayload });
  else if (type === "cabaret") Object.assign(payload, { tour_name: ext.tour_name || null, credits: creditsPayload });
  else if (type === "comedy") Object.assign(payload, { tour_name: ext.tour_name || null, credits: creditsPayload });
  else if (type === "spoken_word") Object.assign(payload, { topic: ext.topic || null, host_organisation: ext.host_organisation || null, credits: creditsPayload });
  else if (type === "exhibition") Object.assign(payload, { exhibition_title: ext.exhibition_title || null, period: ext.period || null, medium: ext.medium || null, credits: creditsPayload });
  else if (type === "screening") Object.assign(payload, { work_id: id(ext.work as NamedRef), credits: creditsPayload });
  else if (type === "other") Object.assign(payload, { credits: creditsPayload });
  return payload;
}

function initFromEvent(event: EventDetail): { base: Record<string, unknown>; ext: Ext } {
  const e = event.extension ?? {};
  const ref = (v: unknown): NamedRef | null => { if (!v || typeof v !== "object") return null; const r = v as Record<string, unknown>; const name = r.name ?? r.title; return r.id && name ? { id: String(r.id), name: String(name) } : null; };
  const base: Record<string, unknown> = {
    title: event.title, date: String(event.date), time: event.time ? String(event.time).slice(0, 5) : "",
    end_time: event.end_time ? String(event.end_time).slice(0, 5) : "",
    venue: event.venue, subtype: event.subtype ?? "", price_paid: event.price_paid ? String(event.price_paid) : "",
    currency: event.currency ?? "EUR", festival: event.festival ?? null, payment_method: event.payment_method ?? null,
    visit: event.visit ? { id: event.visit.id, name: `Visit to ${event.visit.venue.name} — ${event.visit.date}${event.visit.payment_method ? ` · ${event.visit.payment_method.name}` : ""}` } : null,
    rating: event.rating ?? null, rating_context: event.rating_context ?? "", review: event.review ?? "",
    notes: event.notes ?? "", data_completeness: event.data_completeness ?? "",
    language: event.language ?? [],
    full_description: event.full_description ?? "", ai_summary: event.ai_summary ?? "",
    description_source_url: event.description_source_url ?? "",
    links: (event.links ?? []).map((l: Record<string, string>) => ({ url: l.url ?? "", label: l.label ?? "", description: l.description ?? "" })),
  };
  const ext: Ext = {
    work: ref(e.work), production: ref(e.production),
    tour_name: e.tour_name ?? "",
    libretto_language: e.libretto_language ?? "",
    surtitles_languages: Array.isArray(e.surtitles_languages) ? (e.surtitles_languages as string[]).join(", ") : "",
    setlist_fm_url: e.setlist_fm_url ?? "", setlist: Array.isArray(e.setlist) ? e.setlist : [],
    notes_on_performance: e.notes_on_performance ?? "",
    programme: Array.isArray(e.programme) ? (e.programme as Array<Record<string, unknown>>).map((item) => {
      const piece = item.piece as { id: string; name: string } | null;
      const composer = item.composer as { id: string; name: string } | null;
      return {
        piece_id: piece?.id ?? null,
        piece_title: piece?.name ?? "",
        composer: (composer?.id) ? { id: composer.id, name: composer.name } : null,
        composer_text: (!composer?.id && composer?.name) ? composer.name : "",
        soloists: ((item.soloists as Array<{ id: string; name: string }>) ?? []).filter((s) => s.id),
        notes: (item.notes as string) ?? "",
      } as ProgrammeItemState;
    }) : [],
    credits: Array.isArray(e.credits) ? (e.credits as Array<{ role: string; note?: string | null; is_main?: boolean; person: { id: string; name: string } | null; ensemble: { id: string; name: string } | null }>).map((c) => ({ role: c.role, note: c.note ?? null, is_main: c.is_main ?? false, person: c.person ?? null, ensemble: c.ensemble ?? null, useEnsemble: !!c.ensemble })) : [],
    topic: e.topic ?? "", host_organisation: e.host_organisation ?? "",
    exhibition_title: e.exhibition_title ?? "", period: e.period ?? "", medium: e.medium ?? "",
  };
  return { base, ext };
}

export default function AddEvent({ initialEvent }: { initialEvent?: EventDetail }) {
  const router = useRouter();
  const editMode = !!initialEvent;
  const init = initialEvent ? initFromEvent(initialEvent) : null;
  const [step, setStep] = useState<Step>(editMode ? "basic" : "import");
  const [type, setType] = useState<EventType | null>(editMode ? initialEvent!.type as EventType : null);
  const [base, setBase] = useState<Record<string, unknown>>(init?.base ?? { date: new Date().toISOString().slice(0, 10), currency: "EUR" });
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [showNewPM, setShowNewPM] = useState(false);
  const [newPM, setNewPM] = useState({ name: "", total_cost: "", currency: "EUR", purchase_date: new Date().toISOString().slice(0, 10), notes: "" });
  const [ext, setExt] = useState<Ext>(init?.ext ?? {});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [performances, setPerformances] = useState<Array<{ date: string; time: string; label: string }>>([]);
  const endTimeManualRef = useRef(!!init?.base.end_time);

  useEffect(() => { fetchPaymentMethods().then(setPaymentMethods).catch(() => {}); }, []);

  async function handleImport() {
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportError("");
    try {
      const res = await fetch(`/api/scrape?url=${encodeURIComponent(importUrl.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      setBase((b) => ({
        ...b,
        title: data.title ?? b.title,
        full_description: data.description ?? b.full_description,
        description_source_url: data.description_source_url ?? b.description_source_url,
        subtype: data.subtype_suggestion ?? b.subtype,
        date: data.performances?.[0]?.date ?? b.date,
        time: data.performances?.[0]?.time ?? b.time,
      }));
      if (data.type_suggestion && EVENT_TYPES.includes(data.type_suggestion)) {
        setType(data.type_suggestion as EventType);
      }
      if (data.performances?.length > 1) setPerformances(data.performances);
      setStep("basic");
    } catch (e: unknown) {
      setImportError(e instanceof Error ? e.message : "Import failed");
    }
    setImporting(false);
  }

  function setBaseField(k: string, v: unknown) { setBase((b) => ({ ...b, [k]: v })); }
  function setExtField(k: string, v: unknown) { setExt((e) => ({ ...e, [k]: v })); }
  function canProceedBasic() { return base.title && base.date && base.venue; }

  async function handleSubmit() {
    if (!type) return;
    setSubmitting(true);
    setError("");
    try {
      // Create a new museum visit first if requested
      let submitBase = base;
      if (type === "exhibition" && submitBase.newVisit && !(submitBase.visit as NamedRef | null)?.id) {
        const venueId = (submitBase.venue as NamedRef | null)?.id;
        const date = submitBase.date as string;
        if (venueId && date) {
          const pmId = (submitBase.newVisitPaymentMethod as NamedRef | null)?.id ?? null;
          const v = await createMuseumVisit(date, venueId, pmId);
          submitBase = { ...submitBase, visit: { id: v.id, name: `Visit to ${v.venue.name} — ${v.date}` } };
        }
      }
      const payload = buildPayload(type, submitBase, ext);
      let eventId: string;
      if (editMode && initialEvent) {
        await updateEvent(initialEvent.id as unknown as string, payload);
        eventId = initialEvent.id as unknown as string;
      } else {
        const result = await createEvent(type, payload);
        eventId = result.id;
      }
      if (["classical", "opera", "ballet"].includes(type!) && Array.isArray(ext.programme)) {
        const saves: ProgrammeItemSave[] = (ext.programme as ProgrammeItemState[])
          .filter((item) => item.piece_id || item.piece_title.trim())
          .map((item) => ({
            musical_piece_id: item.piece_id,
            piece_title: item.piece_title || undefined,
            composer_id: item.composer?.id || null,
            composer_text: item.composer_text || null,
            soloists: item.soloists.map((s) => s.id),
            notes: item.notes || null,
          }));
        await saveClassicalProgramme(eventId, saves);
      }
      router.push(`/?event=${eventId}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setSubmitting(false);
    }
  }

  const ExtFields = type ? EXTENSION_FIELDS[type] : null;
  const steps = editMode
    ? (step === "type" ? ["type", "basic", "details", "take"] : ["basic", "details", "take"]).filter((s) => s !== "details" || !!ExtFields) as Step[]
    : (["type", "basic", "details", "take"] as Step[]);

  return (
    <div className="max-w-lg mx-auto">
      {editMode && (
        <div className="mb-6">
          <a href="/" className="text-xs text-neutral-400 hover:text-neutral-700">← Back</a>
          <h1 className="font-serif text-2xl text-neutral-900 mt-2">Edit event</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-neutral-400">{type ? TYPE_LABELS[type] : ""} · {String(base.date)}</p>
            <button type="button" className="text-xs text-neutral-300 hover:text-neutral-600 underline underline-offset-2" onClick={() => {
              if (confirm("Changing the event type will clear all type-specific fields (director, cast, etc.). Continue?")) {
                setStep("type");
              }
            }}>Change type</button>
          </div>
        </div>
      )}

      {step !== "import" && (
        <div className="flex items-center gap-2 mb-8">
          {steps.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              {i > 0 && <div className="w-6 h-px bg-neutral-200" />}
              <button type="button" onClick={() => { if (s === "type" || (s === "basic" && type) || (s === "details" && type && canProceedBasic()) || (s === "take" && type && canProceedBasic())) setStep(s); }} className={`text-[10px] uppercase tracking-widest ${step === s ? "text-neutral-900" : "text-neutral-300"}`}>
                {s === "type" ? "Type" : s === "basic" ? "Info" : s === "details" ? "Details" : "Your take"}
              </button>
            </div>
          ))}
        </div>
      )}

      {step === "import" && !editMode && (
        <div>
          <h2 className="font-serif text-xl text-neutral-900 mb-1">Add an event</h2>
          <p className="text-sm text-neutral-400 mb-6">Paste an edfringe.com URL to import, or enter manually.</p>
          <div className="space-y-2 mb-4">
            <input
              type="url"
              value={importUrl}
              onChange={(e) => { setImportUrl(e.target.value); setImportError(""); }}
              placeholder="https://www.edfringe.com/…"
              className="w-full border border-neutral-200 rounded-lg px-3 py-2.5 text-sm text-neutral-800 focus:outline-none focus:border-neutral-400"
              onKeyDown={(e) => { if (e.key === "Enter" && importUrl.trim()) handleImport(); }}
            />
            {importError && <p className="text-xs text-red-400">{importError}</p>}
            <button
              type="button"
              onClick={handleImport}
              disabled={!importUrl.trim() || importing}
              className="w-full py-2.5 text-sm bg-neutral-900 text-white rounded-xl hover:bg-neutral-700 transition-colors disabled:opacity-40"
            >
              {importing ? "Importing…" : "Import from URL"}
            </button>
          </div>
          <div className="flex items-center gap-3 my-4">
            <div className="flex-1 h-px bg-neutral-100" />
            <span className="text-xs text-neutral-300 uppercase tracking-widest">or</span>
            <div className="flex-1 h-px bg-neutral-100" />
          </div>
          <button type="button" onClick={() => setStep("type")} className="w-full py-2.5 text-sm border border-neutral-200 text-neutral-600 rounded-xl hover:border-neutral-400 transition-colors">
            Enter manually
          </button>
        </div>
      )}

      {step === "type" && (
        <div>
          <h2 className="font-serif text-xl text-neutral-900 mb-6">What kind of event?</h2>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {EVENT_TYPES.map((t) => (
              <button key={t} type="button" onClick={() => { if (editMode && t !== type) setExt({}); if (!editMode) setBase((b) => (b.language as string[] | undefined)?.length ? b : { ...b, language: defaultLanguage(t) }); setType(t); setStep("basic"); }} className={`flex flex-col items-center gap-2 border rounded-xl py-4 px-2 transition-colors hover:border-neutral-400 ${type === t ? "border-neutral-800 bg-neutral-50" : "border-neutral-100"}`}>
                <span className="text-neutral-500"><EventTypeIcon type={t} size={20} /></span>
                <span className="text-[11px] text-neutral-600 text-center leading-tight">{TYPE_LABELS[t]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === "basic" && (
        <div>
          <h2 className="font-serif text-xl text-neutral-900 mb-6">{!editMode && <button type="button" onClick={() => setStep("type")} className="text-neutral-300 mr-2 hover:text-neutral-600">←</button>}Basic info</h2>
          <div className="space-y-5">
            {type === "screening" && !editMode && <TmdbFetcher onFetch={(data) => { setBaseField("title", data.title); setBaseField("full_description", data.overview); setBaseField("description_source_url", data.tmdb_url); if (data.director_ref) { setExtField("credits", [{ role: "Director", person: data.director_ref, ensemble: null, note: null }]); } }} />}
            <Field label="Title" required><input className={inputCls} value={(base.title as string) ?? ""} onChange={(e) => setBaseField("title", e.target.value)} autoFocus autoCapitalize="none" /></Field>
            {performances.length > 1 ? (
              <Field label="Performance" required>
                <select className={inputCls} value={`${base.date as string}T${base.time as string}`} onChange={(e) => { const [d, t] = e.target.value.split("T"); setBaseField("date", d); setBaseField("time", t); }}>
                  {performances.map((p) => <option key={p.label} value={`${p.date}T${p.time}`}>{p.label}</option>)}
                </select>
              </Field>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Date" required><input type="date" className={inputCls} value={(base.date as string) ?? ""} onChange={(e) => setBaseField("date", e.target.value)} /></Field>
                  <Field label="Start time"><input type="time" className={inputCls} value={(base.time as string) ?? ""} onChange={(e) => {
                    const newTime = e.target.value;
                    setBaseField("time", newTime);
                    if (!endTimeManualRef.current && newTime) {
                      const dur = isFringeEvent((base.festival as NamedRef | null)?.name) ? 1 : 2;
                      setBaseField("end_time", addHoursToTime(newTime, dur));
                    }
                  }} /></Field>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div />
                  <Field label="End time"><input type="time" className={inputCls} value={(base.end_time as string) ?? ""} onChange={(e) => {
                    endTimeManualRef.current = true;
                    setBaseField("end_time", e.target.value);
                  }} /></Field>
                </div>
              </>
            )}
            <SearchCombo label="Venue" endpoint="venues" value={base.venue as NamedRef | null} onChange={(v) => {
                setBaseField("venue", v);
                if (v && !base.rating_context) {
                  fetch(`/api/venues/${v.id}`).then((r) => r.json()).then((d) => {
                    const map: Record<string, string> = { studio: "studio", intimate: "intimate", small: "studio", medium: "theatre", large: "theatre", arena: "arena" };
                    const ctx = map[d.scale as string];
                    if (ctx) setBaseField("rating_context", ctx);
                  }).catch(() => {});
                }
              }} optional={false} displayFn={(i) => i.parent_name ? `${String(i.name)} — ${String(i.parent_name)}` : String(i.name)} />
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2"><Field label="Price paid"><input type="number" step="0.01" className={inputCls} value={(base.price_paid as string) ?? ""} onChange={(e) => setBaseField("price_paid", e.target.value)} placeholder="0.00" /></Field></div>
              <Field label="Currency"><select className={inputCls} value={(base.currency as string) ?? "EUR"} onChange={(e) => setBaseField("currency", e.target.value)}>{["EUR", "GBP", "AUD", "USD"].map((c) => <option key={c}>{c}</option>)}</select></Field>
            </div>
            <SearchCombo label="Festival (optional)" endpoint="festivals" value={base.festival as NamedRef | null} onChange={(v) => setBaseField("festival", v)} displayFn={(i) => [i.name, i.edition].filter(Boolean).join(" ")} />
            {type === "exhibition" && (
              <div>
                <SearchCombo label="Museum visit (optional)" endpoint="museum-visits" value={base.visit as NamedRef | null} onChange={(v) => { setBaseField("visit", v); setBaseField("newVisit", false); }} allowCreate={false} displayFn={(i) => String(i.name ?? "")} />
                {!(base.visit as NamedRef | null) && (
                  <label className="flex items-center gap-2 mt-2 cursor-pointer">
                    <input type="checkbox" checked={!!(base.newVisit)} onChange={(e) => setBaseField("newVisit", e.target.checked)} className="rounded border-neutral-300" />
                    <span className="text-xs text-neutral-500">Create new visit for this venue &amp; date</span>
                  </label>
                )}
                {!!(base.newVisit) && !(base.visit as NamedRef | null) && (
                  <div className="ml-5 mt-1">
                    <SearchCombo label="Payment method (optional)" endpoint="payment-methods" value={base.newVisitPaymentMethod as NamedRef | null} onChange={(v) => setBaseField("newVisitPaymentMethod", v)} allowCreate={false} showOnFocus displayFn={(i) => String(i.name ?? "")} />
                  </div>
                )}
              </div>
            )}
            {SUBTYPES[type!] && (
              <Field label="Subtype">
                <SubtypeSelect options={SUBTYPES[type!]} value={(base.subtype as string) ?? ""} onChange={(v) => setBaseField("subtype", v)} />
              </Field>
            )}
            <Field label="Language">
              <LanguagePicker value={(base.language as string[] | undefined) ?? []} onChange={(v) => setBaseField("language", v)} />
            </Field>
            <div className="flex justify-end pt-2">
              <button type="button" disabled={!canProceedBasic()} onClick={() => setStep(ExtFields ? "details" : "take")} className="bg-neutral-900 text-white text-sm rounded-lg px-6 py-2.5 hover:bg-neutral-700 transition-colors disabled:opacity-40">Next →</button>
            </div>
          </div>
        </div>
      )}

      {step === "details" && ExtFields && (
        <div>
          <h2 className="font-serif text-xl text-neutral-900 mb-6"><button type="button" onClick={() => setStep("basic")} className="text-neutral-300 mr-2 hover:text-neutral-600">←</button>{TYPE_LABELS[type!]} details</h2>
          <ExtFields ext={ext} set={setExtField} />
          {editMode && initialEvent && ["ballet", "opera", "dance"].includes(type!) && (
            <NobProgrammeFetcher eventId={initialEvent.id as unknown as string} eventType={type!} onDone={() => {}} />
          )}
          {editMode && initialEvent && type === "classical" && (
            <ConcertgebouwProgrammeFetcher eventId={initialEvent.id as unknown as string} onDone={() => {}} />
          )}
          <div className="flex justify-end pt-6"><button type="button" onClick={() => setStep("take")} className="bg-neutral-900 text-white text-sm rounded-lg px-6 py-2.5 hover:bg-neutral-700 transition-colors">Next →</button></div>
        </div>
      )}

      {step === "take" && (
        <div>
          <h2 className="font-serif text-xl text-neutral-900 mb-6"><button type="button" onClick={() => setStep(ExtFields ? "details" : "basic")} className="text-neutral-300 mr-2 hover:text-neutral-600">←</button>Your take <span className="text-neutral-300 font-sans text-sm">(optional)</span></h2>
          <div className="space-y-5">
            <Field label="Rating"><StarPicker value={base.rating as number | null} onChange={(v) => setBaseField("rating", v)} /></Field>
            <Field label="Rating context">
              <select className={inputCls} value={(base.rating_context as string) ?? ""} onChange={(e) => setBaseField("rating_context", e.target.value || null)}>
                <option value="">— select —</option>
                {[["arena", "Arena (10,000+)"], ["theatre", "Theatre (400–10,000)"], ["studio", "Studio (100–400)"], ["intimate", "Intimate (under 100)"], ["outdoor", "Outdoor"], ["gallery", "Gallery / Exhibition"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Payment method">
              <select className={inputCls} value={(base.payment_method as PaymentMethod | null)?.id ?? ""} onChange={(e) => { const pm = paymentMethods.find((p) => p.id === e.target.value) ?? null; setBaseField("payment_method", pm); setShowNewPM(false); }}>
                <option value="">— none —</option>
                {paymentMethods.map((pm) => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
              </select>
              <button type="button" className="text-xs text-neutral-400 hover:text-neutral-700 mt-1.5" onClick={() => setShowNewPM((v) => !v)}>{showNewPM ? "Cancel" : "+ New payment method"}</button>
              {showNewPM && (
                <div className="mt-2 p-3 border border-neutral-100 rounded-lg space-y-2">
                  <input className={inputCls} placeholder="Name (e.g. Museumkaart 2026)" value={newPM.name} onChange={(e) => setNewPM((v) => ({ ...v, name: e.target.value }))} />
                  <div className="grid grid-cols-2 gap-2">
                    <input className={inputCls} type="number" step="0.01" placeholder="Total cost" value={newPM.total_cost} onChange={(e) => setNewPM((v) => ({ ...v, total_cost: e.target.value }))} />
                    <select className={inputCls} value={newPM.currency} onChange={(e) => setNewPM((v) => ({ ...v, currency: e.target.value }))}>{["EUR", "GBP", "AUD", "USD"].map((c) => <option key={c}>{c}</option>)}</select>
                  </div>
                  <input className={inputCls} type="date" value={newPM.purchase_date} onChange={(e) => setNewPM((v) => ({ ...v, purchase_date: e.target.value }))} />
                  <input className={inputCls} placeholder="Notes (optional)" value={newPM.notes} onChange={(e) => setNewPM((v) => ({ ...v, notes: e.target.value }))} />
                  <button type="button" className="w-full text-xs bg-neutral-900 text-white rounded-lg py-2 hover:bg-neutral-700 transition-colors" onClick={async () => { try { const pm = await createPaymentMethod({ ...newPM, total_cost: parseFloat(newPM.total_cost) || 0, notes: newPM.notes || undefined }); setPaymentMethods((prev) => [pm, ...prev]); setBaseField("payment_method", pm); setShowNewPM(false); setNewPM({ name: "", total_cost: "", currency: "EUR", purchase_date: new Date().toISOString().slice(0, 10), notes: "" }); } catch { setError("Failed to create payment method"); } }}>Save payment method</button>
                </div>
              )}
            </Field>
            <Field label="Review"><textarea rows={4} className={`${inputCls} resize-none font-serif leading-relaxed`} value={(base.review as string) ?? ""} onChange={(e) => setBaseField("review", e.target.value)} placeholder="Your thoughts…" /></Field>
            <Field label="Description source URL"><input className={inputCls} type="url" value={(base.description_source_url as string) ?? ""} onChange={(e) => setBaseField("description_source_url", e.target.value)} placeholder="https://venue.com/show-page" /></Field>
            <Field label="Description (verbatim from source)">
              <textarea rows={5} className={`${inputCls} resize-none leading-relaxed`} value={(base.full_description as string) ?? ""} onChange={(e) => setBaseField("full_description", e.target.value)} placeholder="Paste the description from the venue website…" />
              {(base.full_description as string) && <button type="button" className="mt-1.5 text-[10px] text-neutral-400 hover:text-neutral-700 border border-dashed border-neutral-200 rounded px-2 py-1" onClick={() => { const prompt = `Summarise this arts event description in 2–3 sentences for a personal cultural diary. Focus on what makes it distinctive — the artistic form, the creative concept, key performers or companies, and anything unusual or worth knowing. Write in plain prose. Don't start with "This". Don't repeat the title.\n\n${base.full_description as string}`; navigator.clipboard.writeText(prompt); }}>Copy summarise prompt →</button>}
            </Field>
            <Field label="AI summary"><textarea rows={3} className={`${inputCls} resize-none leading-relaxed`} value={(base.ai_summary as string) ?? ""} onChange={(e) => setBaseField("ai_summary", e.target.value)} placeholder="Paste the generated summary here…" /></Field>
            <Field label="Links">
              {((base.links as LinkRow[]) ?? []).map((link, i) => (
                <div key={i} className="space-y-1.5 mb-3 p-3 border border-neutral-100 rounded-lg">
                  <input className={inputCls} placeholder="URL" value={link.url} onChange={(e) => { const links = [...((base.links as LinkRow[]) ?? [])]; links[i] = { ...links[i], url: e.target.value }; setBaseField("links", links); }} />
                  <input className={inputCls} placeholder="Label" value={link.label} onChange={(e) => { const links = [...((base.links as LinkRow[]) ?? [])]; links[i] = { ...links[i], label: e.target.value }; setBaseField("links", links); }} />
                  <button type="button" onClick={() => setBaseField("links", ((base.links as LinkRow[]) ?? []).filter((_, j) => j !== i))} className="text-[11px] text-neutral-400 hover:text-red-400">Remove</button>
                </div>
              ))}
              <button type="button" onClick={() => setBaseField("links", [...((base.links as LinkRow[]) ?? []), { url: "", label: "", description: "" }])} className="text-xs text-neutral-400 hover:text-neutral-700 border border-dashed border-neutral-200 rounded-lg px-3 py-2 w-full">+ Add link</button>
            </Field>
            <Field label="Admin notes"><textarea rows={2} className={`${inputCls} resize-none`} value={(base.notes as string) ?? ""} onChange={(e) => setBaseField("notes", e.target.value)} placeholder="Ticket info, booking notes, etc." /></Field>
            <Field label="Data completeness">
              <div className="flex gap-2">{["complete", "partial", "stub"].map((s) => <button key={s} type="button" onClick={() => setBaseField("data_completeness", s)} className={`flex-1 text-xs py-2 rounded-lg border transition-colors capitalize ${base.data_completeness === s ? "border-neutral-800 bg-neutral-900 text-white" : "border-neutral-200 text-neutral-600 hover:border-neutral-400"}`}>{s}</button>)}</div>
            </Field>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <div className="flex justify-end pt-2">
              <button type="button" disabled={submitting} onClick={handleSubmit} className="bg-neutral-900 text-white text-sm rounded-lg px-8 py-2.5 hover:bg-neutral-700 transition-colors disabled:opacity-40">{submitting ? "Saving…" : editMode ? "Save changes" : "Save event"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
