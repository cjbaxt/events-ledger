export interface PaymentMethodRef {
  id: string;
  name: string;
  total_cost: string;
  currency: string;
  purchase_date: string;
}

export interface NamedRef {
  id: string;
  name: string;
  city?: string | null;
}

export interface EventListItem {
  id: string;
  date: string;
  time: string | null;
  end_time: string | null;
  type: string;
  subtype: string | null;
  title: string;
  venue_id: string;
  venue_name: string;
  venue_city: string | null;
  venue_parent_id: string | null;
  venue_parent_name: string | null;
  festival_id: string | null;
  festival_name: string | null;
  price_paid: string | null;
  currency: string | null;
  payment_method_id: string | null;
  rating: number | null;
  rating_context: string | null;
  data_completeness: string | null;
  primary_entity_name: string | null;
  primary_entity_id: string | null;
  primary_entity_kind: "person" | "ensemble" | null;
  has_review: boolean;
  has_essay: boolean;
  language: string[] | null;
}

export interface EventDetail {
  id: string;
  date: string;
  time: string | null;
  end_time: string | null;
  type: string;
  subtype: string | null;
  title: string;
  venue: NamedRef;
  venue_path: NamedRef[];
  work_id: string | null;
  festival: NamedRef | null;
  visit: { id: string; date: string; venue: NamedRef; payment_method: { id: string; name: string } | null } | null;
  price_paid: string | null;
  currency: string | null;
  payment_method: PaymentMethodRef | null;
  rating: number | null;
  rating_context: string | null;
  notes: string | null;
  review: string | null;
  links: Array<{ url: string; label?: string }> | null;
  data_completeness: string | null;
  language: string[] | null;
  full_description: string | null;
  ai_summary: string | null;
  description_source_url: string | null;
  related_events: Array<{ id: string; title: string; date: string; type: string }>;
  extension: Record<string, unknown> | null;
}
