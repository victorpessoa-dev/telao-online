/** Maps a raw sponsor row into the application's stable sponsor contract. */
export function mapSponsorRow(row) {
  if (!row) return null;

  return {
    id: row.id,
    slug: row.slug || "",
    name: row.name,
    type: row.kind,
    src: row.media_url || row.image_url || "",
    mediaType: row.media_type || "image",
    websiteUrl: row.website_url || "",
    duration: Math.max(3, Number(row.duration_seconds) || 10),
    scheduleDuration: Number(row.schedule_duration_seconds) || null,
    views: Math.max(0, Number(row.views) || 0),
    // Historical time is cumulative: changing the configured duration affects
    // only future displays, never the time already recorded.
    totalSeconds: Math.max(0, Number(row.total_seconds) || 0),
    // Public RPCs already return only active sponsors and omit this internal
    // column. Treat its absence as active instead of removing every ad.
    active: row.active !== false,
    lastDisplayedAt: row.last_displayed_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

/** Removes administrative-only fields before a sponsor reaches public playback. */
export function mapPublicAdRow(row) {
  const sponsor = mapSponsorRow(row);
  if (!sponsor) return null;

  return {
    id: sponsor.id,
    name: sponsor.name,
    type: sponsor.type,
    src: sponsor.src,
    mediaType: sponsor.mediaType,
    duration: sponsor.duration,
    views: sponsor.views,
    totalSeconds: sponsor.totalSeconds,
    websiteUrl: sponsor.websiteUrl,
    lastDisplayedAt: sponsor.lastDisplayedAt,
  };
}

/** Maps one persisted display impression to the reporting view model. */
export function mapSponsorImpressionRow(row) {
  return {
    id: row.id,
    displayedAt: row.displayed_at,
    durationSeconds: row.duration_seconds || 0,
    viewsCount: row.views_count || 1,
    source: row.source || "telao",
  };
}

/** Maps one official display period and keeps its individual cycles available. */
export function mapSponsorReportSession(row) {
  return {
    id: row.id,
    openedAt: row.opened_at,
    closedAt: row.closed_at || null,
    viewsCount: Math.max(0, Number(row.views_count) || 0),
    totalSeconds: Math.max(0, Number(row.total_seconds) || 0),
    events: Array.isArray(row.events)
      ? row.events.map(mapSponsorImpressionRow)
      : [],
  };
}

/** Marks a mapped sponsor as originating from the persisted Supabase store. */
export function mapSponsorStoreRow(row) {
  const sponsor = mapSponsorRow(row);
  if (!sponsor) return null;

  return {
    ...sponsor,
    sourceType: "supabase",
  };
}

/** Converts validated interface values to the column names expected by Supabase. */
export function buildSponsorPayload(ad) {
  const mediaType = ad.mediaType === "video" ? "video" : "image";
  const mediaUrl = String(ad.src || "").trim();

  return {
    name: String(ad.name || "").trim(),
    kind: ad.type || "NORMAL",
    media_url: mediaUrl,
    image_url: mediaType === "image" ? mediaUrl : null,
    media_type: mediaType,
    website_url: String(ad.websiteUrl || "").trim() || null,
    duration_seconds: Math.max(3, Number(ad.duration) || 10),
    active: ad.active ?? true,
    slug: ad.slug || null,
  };
}
