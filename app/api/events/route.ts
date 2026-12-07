import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { extensionTable } from "@/lib/event-types";
import type { EventListItem } from "@/lib/types";
import { isGuestRequest, guestDenied } from "@/lib/guest";
import { requireOwner } from "@/lib/auth";
import { upsertGCalEvent } from "@/lib/google-calendar";

export async function POST(req: NextRequest) {
  const deny = await requireOwner(); if (deny) return deny;
  const body = await req.json();
  const { type, ...fields } = body as { type: string } & Record<string, unknown>;
  if (!type) return NextResponse.json({ error: "type required" }, { status: 400 });

  const supabase = createServiceClient();

  // Separate base event fields from extension fields
  const BASE_FIELDS = new Set(["venue_id", "title", "date", "time", "end_time", "price_paid", "currency",
    "festival_id", "payment_method_id", "notes", "rating", "rating_context", "review",
    "data_completeness", "full_description", "ai_summary", "description_source_url", "subtype", "links", "language"]);

  const baseInsert: Record<string, unknown> = { id: randomUUID(), type, created_at: new Date().toISOString() };
  const extInsert: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(fields)) {
    if (BASE_FIELDS.has(k)) baseInsert[k] = v;
    else if (k !== "credits") extInsert[k] = v;
    // "credits" is handled separately below via event_credit inserts
  }

  const { data: event, error: eventErr } = await supabase.from("event").insert(baseInsert).select("id").single();
  if (eventErr || !event) return NextResponse.json({ error: eventErr?.message ?? "Insert failed" }, { status: 500 });

  const extTable = extensionTable(type);
  if (extTable) {
    const { error: extErr } = await supabase.from(extTable).insert({ event_id: event.id, ...extInsert });
    if (extErr) console.error("Extension insert error:", extErr);
  }

  // Handle credits
  if (Array.isArray(fields.credits)) {
    const credits = fields.credits as Array<{ role: string; person_id: string; sort_order: number }>;
    if (credits.length) {
      await supabase.from("event_credit").insert(credits.map((c) => ({ event_id: event.id, ...c })));
    }
  }

  // Push to Google Calendar (non-blocking — don't fail the request if GCal is down)
  if (baseInsert.date && baseInsert.title) {
    const venueId = baseInsert.venue_id as string | undefined;
    Promise.resolve().then(async () => {
      try {
        let venueCountry: string | null = null;
        let venueCity: string | null = null;
        let festivalName: string | null = null;
        if (venueId) {
          const { data: v } = await supabase.from("venue").select("country, city").eq("id", venueId).single();
          venueCountry = v?.country ?? null;
          venueCity = v?.city ?? null;
        }
        if (baseInsert.festival_id) {
          const { data: f } = await supabase.from("festival").select("name, edition").eq("id", baseInsert.festival_id as string).single();
          if (f) festivalName = [f.name, f.edition].filter(Boolean).join(" ");
        }
        await upsertGCalEvent({
          id: event.id,
          title: baseInsert.title as string,
          date: baseInsert.date as string,
          time: (baseInsert.time as string | null) ?? null,
          venue_name: null,
          venue_city: venueCity,
          venue_country: venueCountry,
          festival_name: festivalName,
          notes: (baseInsert.notes as string | null) ?? null,
        });
      } catch (e) {
        console.error("GCal sync error (create):", e);
      }
    });
  }

  return NextResponse.json({ id: event.id });
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const type = searchParams.get("type") || null;
  const q = searchParams.get("q") || null;
  const festival_id = searchParams.get("festival_id") || null;
  const limit = parseInt(searchParams.get("limit") ?? "500");
  const offset = parseInt(searchParams.get("offset") ?? "0");

  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_events_list", {
    p_type: type,
    p_q: q,
    p_festival_id: festival_id,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    console.error("get_events_list error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const items: EventListItem[] = (data ?? []).map((r: Record<string, unknown>) => ({
    id: r.id as string,
    date: r.date as string,
    time: r.time as string | null,
    type: r.type as string,
    subtype: r.subtype as string | null,
    title: r.title as string,
    venue_id: r.venue_id as string,
    venue_name: r.venue_name as string,
    venue_city: (r.venue_city as string | null) ?? null,
    venue_parent_id: r.venue_parent_id as string | null ?? null,
    venue_parent_name: r.venue_parent_name as string | null ?? null,
    festival_id: r.festival_id as string | null,
    festival_name: r.festival_name as string | null,
    price_paid: r.price_paid != null ? String(r.price_paid) : null,
    currency: r.currency as string | null,
    payment_method_id: r.payment_method_id as string | null,
    rating: r.rating as number | null,
    rating_context: r.rating_context as string | null,
    data_completeness: r.data_completeness as string | null,
    primary_entity_name: r.primary_entity_name as string | null,
    primary_entity_id: r.primary_entity_id as string | null,
    primary_entity_kind: r.primary_entity_kind as "person" | "ensemble" | null,
    has_review: r.has_review as boolean,
    has_essay: r.has_essay as boolean,
    language: (r.language as string[] | null) ?? null,
  }));

  const res = NextResponse.json(items);
  res.headers.set("Cache-Control", "private, max-age=30, stale-while-revalidate=300");
  res.headers.set("Access-Control-Allow-Origin", "*");
  return res;
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}
