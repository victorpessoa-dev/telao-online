"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  Clock3,
  Eye,
  Gauge,
  MapPin,
  Play,
  Search,
  Users,
  Video,
  ImageIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import AppFooter from "@/components/shared/app-footer";
import EmptyState from "@/components/shared/empty-state";
import LoadingState from "@/components/shared/loading-state";
import PageError from "@/components/shared/page-error";
import PaginationControls from "@/components/shared/pagination-controls";
import PublicNavbar from "@/components/shared/public-navbar";
import { normalizeSocialLinks } from "@/components/shared/social-links";
import StaticMediaFrame from "@/components/shared/static-media-frame";
import SponsorInvitation from "@/components/public/sponsor-invitation";
import { mapSponsorRow } from "@/lib/mappers/sponsors";
import { formatRegistrationDate } from "@/lib/utils/date";

function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const remainingSeconds = Math.round(total % 60);
  return minutes > 0
    ? `${minutes}m ${remainingSeconds}s`
    : `${remainingSeconds}s`;
}

function SponsorPreview({ sponsor }) {
  const mediaType = sponsor.mediaType || "image";
  // Check for video or image type, otherwise show "media" badge
  const isVideo = mediaType === "video";
  const isImage = mediaType === "image";
  const isMedia = !isVideo && !isImage;
  // Tag sizes: "sm" for small/media, "md" for video/image
  const tagSize = isMedia ? "sm" : "md";
  return (
    <div
      className={`flex h-full w-full items-center justify-center overflow-hidden bg-black relative`}
    >
      <StaticMediaFrame
        src={sponsor.src}
        alt={sponsor.name}
        type={mediaType}
        className="h-full w-full object-cover object-center"
      />
      {isVideo && (
        <span
          className={`absolute top-2 left-2 rounded-md bg-white/95 px-1.5 py-0.5 text-xs font-medium text-gray-800 shadow-sm inline-flex items-center`}
        >
          <Video className="h-2.5 w-2.5 mr-1" />
          Vídeo
        </span>
      )}
      {!isVideo && !isMedia && (
        <span
          className={`absolute top-2 left-2 rounded-md bg-white/95 px-1.5 py-0.5 text-xs font-medium text-gray-800 shadow-sm inline-flex items-center`}
        >
          <ImageIcon className="h-2.5 w-2.5 mr-1" />
          Imagem
        </span>
      )}
      {isMedia && (
        <span
          className={`absolute top-2 left-2 rounded-md bg-white/95 px-1 py-0.5 text-xs font-medium text-gray-800 shadow-sm inline-flex items-center`}
        >
          <Video className="h-2 w-2 mr-0.5" />
          Mídia
        </span>
      )}
    </div>
  );
}

function ProfileMetric({
  icon: Icon,
  label,
  value,
  detail,
  index,
  reduceMotion,
}) {
  return (
    <motion.article
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : 0.3,
        delay: reduceMotion ? 0 : 0.08 + index * 0.05,
        ease: "easeOut",
      }}
      className="rounded-xl border border-border bg-card p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {value}
          </p>
        </div>
        <span className="rounded-lg bg-primary/10 p-2.5 text-primary">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{detail}</p>
    </motion.article>
  );
}

export default function ChurchPublicPage() {
  const params = useParams();
  const slug = typeof params?.churchSlug === "string" ? params.churchSlug : "";
  const [church, setChurch] = useState(null);
  const [sponsors, setSponsors] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [sponsorPage, setSponsorPage] = useState(1);
  const [sponsorsPerPage, setSponsorsPerPage] = useState(25);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let cancelled = false;

    async function loadChurch() {
      if (!slug) return;
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/igreja/${encodeURIComponent(slug)}`);
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.church)
          throw new Error(payload.error || "Igreja não encontrada.");

        if (cancelled) return;
        setChurch(payload.church);
        setSponsors((payload.sponsors || []).map(mapSponsorRow).filter(Boolean));

        void fetch(`/api/igreja/${encodeURIComponent(slug)}/visita`, {
          method: "POST",
          keepalive: true,
        })
          .then((visitResponse) => visitResponse.json())
          .then((visitPayload) => {
            if (cancelled || !visitPayload?.counted) return;
            setChurch((current) =>
              current
                ? { ...current, public_views: visitPayload.views }
                : current,
            );
          })
          .catch(() => {});
      } catch (cause) {
        if (!cancelled) {
          setChurch(null);
          setSponsors([]);
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível carregar esta igreja.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadChurch();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const updatePageSize = () =>
      setSponsorsPerPage(mediaQuery.matches ? 50 : 25);

    updatePageSize();
    mediaQuery.addEventListener("change", updatePageSize);
    return () => mediaQuery.removeEventListener("change", updatePageSize);
  }, []);

  const filteredSponsors = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase("pt-BR");
    if (!term) return sponsors;
    return sponsors.filter((sponsor) =>
      sponsor.name.toLocaleLowerCase("pt-BR").includes(term),
    );
  }, [searchTerm, sponsors]);
  const sponsorTotalPages = Math.max(
    1,
    Math.ceil(filteredSponsors.length / sponsorsPerPage),
  );
  const paginatedSponsors = useMemo(() => {
    const start = (sponsorPage - 1) * sponsorsPerPage;
    return filteredSponsors.slice(start, start + sponsorsPerPage);
  }, [filteredSponsors, sponsorPage, sponsorsPerPage]);

  useEffect(() => {
    setSponsorPage(1);
  }, [searchTerm, sponsorsPerPage]);

  useEffect(() => {
    if (sponsorPage > sponsorTotalPages) setSponsorPage(sponsorTotalPages);
  }, [sponsorPage, sponsorTotalPages]);
  const socialLinks = normalizeSocialLinks({
    parishSocialLinks: church?.social_links,
  });
  const profileMetrics = useMemo(() => {
    const activeSponsors = sponsors.length;
    const totalSeconds = sponsors.reduce(
      (total, sponsor) => total + (Number(sponsor.totalSeconds) || 0),
      0,
    );
    const totalDisplays = sponsors.reduce(
      (total, sponsor) => total + (Number(sponsor.views) || 0),
      0,
    );

    return {
      activeSponsors,
      totalSeconds,
      totalDisplays,
      averageSeconds:
        activeSponsors > 0 ? Math.round(totalSeconds / activeSponsors) : 0,
      profileViews: Number(church?.public_views) || 0,
    };
  }, [church?.public_views, sponsors]);

  if (loading)
    return <LoadingState fullScreen label="Carregando página da igreja..." />;

  if (!church) {
    return (
      <PageError
        title="Igreja não encontrada."
        description={error || "Confira o endereço acessado."}
        homeHref="/igrejas"
        homeLabel="Ver igrejas"
        eyebrow="Igreja não encontrada"
      />
    );
  }

  return (
    <div className="public-page-shell flex min-h-dvh flex-col bg-background">
      <PublicNavbar />
      <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 space-y-8 px-4 py-8 sm:px-6 md:px-8 lg:px-10">
        <Link href="/igrejas" className="back-link">
          <ArrowLeft className="h-4 w-4" />
          Ver igrejas
        </Link>
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.35, ease: "easeOut" }}
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          <div className="relative h-40 bg-muted sm:h-52">
            {church.cover_url ? (
              <>
                <img
                  src={church.cover_url}
                  alt=""
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-black/20" />
              </>
            ) : null}
          </div>
          <div className="relative p-5 sm:p-6">
            <div className="absolute -top-12 flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border-4 border-card bg-card sm:-top-14 sm:h-28 sm:w-28">
              <img
                src={church.logo_url || "/brand/logo-telao-online.webp"}
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="mt-11 flex flex-col gap-4 sm:mt-14 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h1 className="break-words text-2xl font-bold sm:text-3xl">
                  {church.name}
                </h1>
                {church.city && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="h-4 w-4" />
                    {church.city}
                  </p>
                )}
              </div>
              {socialLinks.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {socialLinks.map(({ key, label, url, Icon }) => (
                    <a
                      key={key}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={label}
                      title={label}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-muted/40 text-muted-foreground transition hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-9"
                    >
                      <Icon className="h-4 w-4" />
                      <span className="sr-only">{label}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.section>

        <SponsorInvitation church={church} slug={slug} sponsors={sponsors} />

        <section
          aria-label="Resumo do evento"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <ProfileMetric
            icon={Users}
            label="Patrocínios ativos"
            value={profileMetrics.activeSponsors}
            detail="Apoiadores disponíveis neste evento"
            index={0}
            reduceMotion={reduceMotion}
          />
          <ProfileMetric
            icon={Clock3}
            label="Tempo exibido"
            value={formatDuration(profileMetrics.totalSeconds)}
            detail="Soma do tempo registrado no telão"
            index={1}
            reduceMotion={reduceMotion}
          />
          <ProfileMetric
            icon={Gauge}
            label="Média por patrocínio"
            value={formatDuration(profileMetrics.averageSeconds)}
            detail="Tempo total dividido pelos apoiadores ativos"
            index={2}
            reduceMotion={reduceMotion}
          />
          <ProfileMetric
            icon={BarChart3}
            label="Visitas ao perfil"
            value={profileMetrics.profileViews.toLocaleString("pt-BR")}
            detail={`${profileMetrics.totalDisplays.toLocaleString("pt-BR")} exibições registradas`}
            index={3}
            reduceMotion={reduceMotion}
          />
        </section>

        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-semibold">Patrocinadores do evento</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Conheça os apoiadores e abra cada perfil para consultar o
              relatório público de exibições.
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Buscar patrocinador"
                className="h-11 pl-9"
              />
            </div>
            <Link
              href={`/${slug}/ads-telao`}
              target="_blank"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 self-center rounded-md border border-primary/30 px-3 text-sm font-semibold text-primary transition-colors hover:border-primary hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:rounded-none sm:border-x-0 sm:border-t-0 sm:border-b-2 sm:px-0 sm:pb-1 sm:hover:border-foreground sm:hover:bg-transparent sm:hover:text-foreground"
            >
              <Play className="h-4 w-4" />
              Telão
            </Link>
          </div>
        </section>

        {filteredSponsors.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhum patrocinador encontrado"
            description="Não há patrocinadores ativos para exibir no momento."
          />
        ) : (
          <section className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {paginatedSponsors.map((sponsor, index) => (
              <motion.div
                key={sponsor.id}
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduceMotion ? 0 : 0.28,
                  delay: reduceMotion ? 0 : Math.min(index * 0.035, 0.2),
                }}
              >
                <Link
                  href={`/${slug}/parceiros/${sponsor.slug}`}
                  className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="h-full overflow-hidden transition active:scale-[0.99] group-hover:border-primary/60 group-hover:shadow-md motion-reduce:transition-none">
                    <div className="aspect-video">
                      <SponsorPreview sponsor={sponsor} />
                    </div>
                    <CardContent className="flex items-start justify-between gap-3 p-4 min-[420px]:p-3">
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 break-words text-sm font-semibold">
                          {sponsor.name}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDuration(sponsor.duration)} por exibição
                        </p>
                        {formatRegistrationDate(sponsor.createdAt) ? (
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarDays aria-hidden="true" className="h-3 w-3 shrink-0" />
                            <time dateTime={sponsor.createdAt}>
                              Cadastrado em {formatRegistrationDate(sponsor.createdAt)}
                            </time>
                          </p>
                        ) : null}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs tabular-nums text-muted-foreground">
                        <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                        {sponsor.views}
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </motion.div>
            ))}
          </section>
        )}
        {filteredSponsors.length ? (
          <PaginationControls
            currentPage={sponsorPage}
            totalPages={sponsorTotalPages}
            totalItems={filteredSponsors.length}
            itemLabel="patrocinadores"
            onPageChange={setSponsorPage}
          />
        ) : null}
      </main>
      <AppFooter />
    </div>
  );
}
