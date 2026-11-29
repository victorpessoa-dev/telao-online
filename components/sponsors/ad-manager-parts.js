"use client";

import { useEffect, useRef, useState } from "react";
import {
  Image as ImageIcon,
  Maximize2,
  Minus,
  Move,
  Plus,
  Pipette,
  RotateCcw,
  Trash2,
  Video,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import StaticMediaFrame from "@/components/shared/static-media-frame";
import { useMediaBackgroundColor } from "@/components/sponsors/telao-media";
import { getYouTubeThumbnail } from "@/lib/utils/video-source";

export function MediaPreview({ ad, compact = false }) {
  const previewAspect = {
    square: "aspect-square",
    portrait: "aspect-[9/16] max-w-[18rem]",
    landscape: "aspect-video",
  }[ad?.imageCrop?.aspect] || "aspect-video";
  const sizeClass = compact ? "h-14 w-20" : `${previewAspect} w-full`;
  const detectedBackgroundColor = useMediaBackgroundColor(ad?.src, ad?.mediaType);
  const backgroundColor = ad?.imageCrop?.backgroundColor || detectedBackgroundColor;
  const fitMode = ad?.imageCrop?.fitMode === "contain" ? "contain" : "cover";
  const zoom = Number(ad?.imageCrop?.zoom) || 1;
  const cropX = Number(ad?.imageCrop?.x ?? 50);
  const cropY = Number(ad?.imageCrop?.y ?? 50);
  const mediaStyle =
    fitMode === "contain"
      ? undefined
      : {
          objectPosition: `${cropX}% ${cropY}%`,
          transform: zoom === 1 ? undefined : `scale(${zoom})`,
          transformOrigin: `${cropX}% ${cropY}%`,
        };
  const backgroundStyle = {
    backgroundColor,
    backgroundImage: `radial-gradient(circle at center, color-mix(in srgb, ${backgroundColor} 82%, white 18%), ${backgroundColor})`,
  };

  if (!ad.src) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg bg-muted ${sizeClass}`}
      >
        <ImageIcon className="h-8 w-8 text-muted-foreground/50" />
      </div>
    );
  }

  if (ad.mediaType === "video") {
    const youtubeThumbnail = getYouTubeThumbnail(ad.src);
    return (
      <div
        className={`${sizeClass} shrink-0 overflow-hidden rounded-lg`}
        style={backgroundStyle}
      >
        {youtubeThumbnail ? (
          <img
            src={youtubeThumbnail}
            alt={`Prévia de ${ad.name || "vídeo"}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            style={mediaStyle}
          />
        ) : (
          <StaticMediaFrame
            src={ad.src}
            type="video"
            className="h-full w-full object-cover object-center"
          />
        )}
      </div>
    );
  }

  if (ad.mediaType === "image") {
    return (
      <div
        className={`${sizeClass} shrink-0 overflow-hidden rounded-lg`}
        style={backgroundStyle}
      >
        <StaticMediaFrame
          src={ad.src}
          alt={ad.name || "Patrocínio"}
          className={`h-full w-full ${fitMode === "contain" ? "object-contain" : "object-cover"}`}
          style={mediaStyle}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-lg`}
      style={backgroundStyle}
    >
      <img
        src={ad.src}
        alt={ad.name || "Patrocínio"}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover"
        style={mediaStyle}
      />
    </div>
  );
}

export function TypeBadge({ ad }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge
        className={ad.type === "MASTER" ? "bg-yellow-500 text-yellow-950" : ""}
      >
        {ad.type === "MASTER" ? <Zap className="mr-1 h-3 w-3" /> : null}
        {ad.type}
      </Badge>
      <Badge variant="secondary">
        {ad.mediaType === "video" ? (
          <Video className="mr-1 h-3 w-3" />
        ) : (
          <ImageIcon className="mr-1 h-3 w-3" />
        )}
        {ad.mediaType === "video" ? "Vídeo" : "Imagem"}
      </Badge>
    </div>
  );
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function slugifySponsorName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const COLOR_PRESETS = [
  "#050505",
  "#FFFFFF",
  "#0F172A",
  "#0B4F8A",
  "#7C2D12",
  "#166534",
];

function isHexColor(value) {
  return /^#[0-9A-F]{6}$/i.test(String(value || ""));
}

/** A controlled color dialog keeps the edit reversible until it is applied. */
function BackgroundColorPicker({ value = "#050505", onChange }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [pickerError, setPickerError] = useState("");
  const [isCollectingScreenColor, setIsCollectingScreenColor] = useState(false);

  useEffect(() => {
    if (!open) setDraft(value);
  }, [open, value]);

  const collectScreenColor = async () => {
    setPickerError("");
    if (!("EyeDropper" in window)) {
      setPickerError("O conta-gotas não é compatível com este navegador.");
      return;
    }

    document.documentElement.dataset.nativeEyeDropperActive = "true";
    setIsCollectingScreenColor(true);
    try {
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      const result = await new window.EyeDropper().open();
      setDraft(result.sRGBHex.toUpperCase());
    } catch {
      // Cancelling the browser picker is an expected outcome.
    } finally {
      delete document.documentElement.dataset.nativeEyeDropperActive;
      setIsCollectingScreenColor(false);
    }
  };

  const apply = () => {
    if (!isHexColor(draft)) {
      setPickerError("Informe uma cor hexadecimal no formato #RRGGBB.");
      return;
    }
    onChange(draft.toUpperCase());
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between rounded-lg border border-input bg-background px-3 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen(true)}
        aria-label={`Escolher cor de fundo atual ${value}`}
      >
        <span className="flex items-center gap-3">
          <span
            className="h-6 w-6 rounded-md border border-border shadow-sm"
            style={{ backgroundColor: isHexColor(value) ? value : "#050505" }}
            aria-hidden="true"
          />
          <span>Escolher cor</span>
        </span>
        <span className="font-mono text-xs uppercase text-muted-foreground">{value}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent draggable className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cor de fundo</DialogTitle>
            <DialogDescription>
              Use uma cor sólida, escolha uma sugestão ou colete uma cor visível na tela.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div
              className="h-24 rounded-xl border border-border shadow-inner"
              style={{ backgroundColor: isHexColor(draft) ? draft : "#050505" }}
              aria-label={`Prévia da cor ${draft}`}
            />
            <div className="grid grid-cols-6 gap-2" aria-label="Cores sugeridas">
              {COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Usar ${color}`}
                  title={color}
                  onClick={() => setDraft(color)}
                  className={`h-10 rounded-md border-2 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${draft.toUpperCase() === color ? "border-primary" : "border-transparent"}`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value.toUpperCase())}
                className="font-mono uppercase"
                maxLength={7}
                aria-label="Código hexadecimal da cor"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={collectScreenColor}
                disabled={isCollectingScreenColor}
                aria-label={
                  isCollectingScreenColor
                    ? "Conta-gotas ativo"
                    : "Coletar cor da tela com conta-gotas"
                }
                title={
                  isCollectingScreenColor
                    ? "Conta-gotas ativo"
                    : "Coletar cor da tela"
                }
              >
                <Pipette className="h-4 w-4" />
              </Button>
            </div>
            {isCollectingScreenColor ? (
              <p className="sr-only" role="status">
                Conta-gotas ativo. Clique para escolher uma cor ou pressione Escape para cancelar.
              </p>
            ) : null}
            {pickerError ? <p className="text-sm text-destructive">{pickerError}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={apply}>Aplicar cor</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ImageCropCanvas({ ad, setAd }) {
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const [imageRatio, setImageRatio] = useState(16 / 9);
  const crop = ad.imageCrop || {};
  const zoom = clamp(Number(crop.zoom) || 1, 1, 3);
  const cropX = clamp(Number(crop.x ?? 50), 0, 100);
  const cropY = clamp(Number(crop.y ?? 50), 0, 100);
  const fitMode = crop.fitMode === "contain" ? "contain" : "cover";
  const aspect = crop.aspect || "source";
  const frameAspect =
    { square: 1, landscape: 16 / 9, portrait: 9 / 16 }[aspect] ||
    imageRatio;

  const updateCrop = (updates) => {
    setAd((current) => ({
      ...current,
      imageCrop: { ...current.imageCrop, ...updates },
    }));
  };

  const handleWheel = (event) => {
    if (fitMode === "contain") return;
    event.preventDefault();
    const direction = event.deltaY < 0 ? 1 : -1;
    const nextZoom = clamp(zoom + direction * 0.1, 1, 3);
    updateCrop({ zoom: Number(nextZoom.toFixed(2)) });
  };

  const handlePointerDown = (event) => {
    if (fitMode === "contain") return;
    const frame = frameRef.current;
    if (!frame) return;

    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      cropX,
      cropY,
      width: Math.max(1, frame.clientWidth),
      height: Math.max(1, frame.clientHeight),
    };
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const nextX = clamp(
      drag.cropX - ((event.clientX - drag.startX) / drag.width) * (100 / zoom),
      0,
      100,
    );
    const nextY = clamp(
      drag.cropY - ((event.clientY - drag.startY) / drag.height) * (100 / zoom),
      0,
      100,
    );
    updateCrop({ x: Math.round(nextX), y: Math.round(nextY) });
  };

  const stopDragging = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-lg border border-primary/15 bg-primary/5 p-3">
        <Move className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-sm text-muted-foreground">
          {fitMode === "contain"
            ? "A imagem inteira será mantida; a cor escolhida preencherá as áreas que sobrarem."
            : "Arraste a imagem para definir o enquadramento. Você também pode usar a roda do mouse ou os controles abaixo para aproximar."}
        </p>
      </div>
      <div
        ref={frameRef}
        className={`relative w-full touch-none select-none overflow-hidden rounded-lg border border-border bg-muted shadow-inner ${fitMode === "contain" ? "" : "cursor-grab active:cursor-grabbing"}`}
        style={{
          aspectRatio: frameAspect,
          backgroundColor:
            fitMode === "contain" ? crop.backgroundColor || "#050505" : undefined,
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
        role="application"
        aria-label="Editor de recorte da imagem"
      >
        <img
          src={ad.src}
          alt="Prévia do recorte da imagem"
          draggable={false}
          className={`pointer-events-none absolute inset-0 h-full w-full ${fitMode === "contain" ? "object-contain" : "object-cover"}`}
          style={
            fitMode === "contain"
              ? { backgroundColor: crop.backgroundColor || "#050505" }
              : {
                  objectPosition: `${cropX}% ${cropY}%`,
                  transform: zoom === 1 ? undefined : `scale(${zoom})`,
                  transformOrigin: `${cropX}% ${cropY}%`,
                }
          }
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth && naturalHeight)
              setImageRatio(naturalWidth / naturalHeight);
          }}
        />
        <div className="pointer-events-none absolute inset-0 border-2 border-primary/70" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,transparent_33.2%,hsl(var(--border)/0.55)_33.5%,transparent_33.8%,transparent_66.2%,hsl(var(--border)/0.55)_66.5%,transparent_66.8%),linear-gradient(to_bottom,transparent_33.2%,hsl(var(--border)/0.55)_33.5%,transparent_33.8%,transparent_66.2%,hsl(var(--border)/0.55)_66.5%,transparent_66.8%)]" />
        {fitMode === "cover" ? (
          <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-background/85 px-2 py-1 text-xs font-medium tabular-nums text-foreground shadow-sm">
            {zoom.toFixed(2)}×
          </div>
        ) : null}
      </div>
    </div>
  );
}

function formatVideoTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

function VideoTrimEditor({ ad, setAd, durationSeconds }) {
  const videoRef = useRef(null);
  const timelineRef = useRef(null);
  const dragRef = useRef(null);
  const [sourceDuration, setSourceDuration] = useState(
    Number(ad.videoTrim?.sourceDurationSeconds) || 0,
  );
  const clipDuration = clamp(Number(durationSeconds) || 10, 3, 30);
  const maximumStart = Math.max(0, sourceDuration - clipDuration);
  const requiresTrim = sourceDuration > clipDuration;
  const startSeconds = clamp(
    Number(ad.videoTrim?.startSeconds) || 0,
    0,
    maximumStart,
  );
  const clipEnd = Math.min(sourceDuration, startSeconds + clipDuration);
  const frameWidth = sourceDuration
    ? Math.min(100, (clipDuration / sourceDuration) * 100)
    : 100;
  const frameLeft = sourceDuration ? (startSeconds / sourceDuration) * 100 : 0;

  const updateStart = (nextStart) => {
    const next = clamp(Number(nextStart) || 0, 0, maximumStart);
    setAd((current) => ({
      ...current,
      videoTrim: {
        ...current.videoTrim,
        startSeconds: Number(next.toFixed(1)),
        durationSeconds: clipDuration,
        sourceDurationSeconds: sourceDuration,
      },
    }));
    if (videoRef.current) videoRef.current.currentTime = next;
  };

  const moveFrameFromPointer = (event) => {
    const timeline = timelineRef.current;
    const drag = dragRef.current;
    if (!timeline || !drag) return;
    const ratio = clamp(
      (event.clientX - timeline.getBoundingClientRect().left) /
        Math.max(1, timeline.clientWidth),
      0,
      1,
    );
    updateStart((ratio - drag.grabOffset) * sourceDuration);
  };

  const startFrameDrag = (event) => {
    if (!requiresTrim) return;
    const timeline = timelineRef.current;
    if (!timeline) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const ratio = clamp(
      (event.clientX - timeline.getBoundingClientRect().left) /
        Math.max(1, timeline.clientWidth),
      0,
      1,
    );
    dragRef.current = {
      pointerId: event.pointerId,
      grabOffset: ratio - frameLeft / 100,
    };
    moveFrameFromPointer(event);
  };

  const moveFrameDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      moveFrameFromPointer(event);
    }
  };

  const stopFrameDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-primary/15 bg-primary/5 p-3 text-sm text-muted-foreground">
        {requiresTrim
          ? `Selecione um trecho de até ${clipDuration}s. Vídeo final será sem áudio e em MP4, com no máximo 40s totais.`
          : "O vídeo será salvo inteiro, sem áudio e em MP4, com no máximo 40s totais."}
      </div>
      <video
        ref={videoRef}
        src={ad.src}
        controls
        muted
        playsInline
        preload="metadata"
        className="aspect-video w-full rounded-lg bg-black"
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          if (!Number.isFinite(duration) || duration <= 0) return;
          setSourceDuration(duration);
          setAd((current) => ({
            ...current,
            videoTrim: {
              ...current.videoTrim,
              startSeconds: clamp(
                Number(current.videoTrim?.startSeconds) || 0,
                0,
                Math.max(0, duration - clipDuration),
              ),
              durationSeconds: Math.min(clipDuration, duration),
              sourceDurationSeconds: duration,
            },
          }));
        }}
      />
      {sourceDuration > 0 ? (
        <>
          {requiresTrim ? (
          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
            <div
              ref={timelineRef}
              className="relative h-10 touch-none select-none overflow-hidden rounded bg-muted"
              role="slider"
              tabIndex={0}
              aria-label="Trecho selecionado do vídeo"
              aria-valuemin={0}
              aria-valuemax={maximumStart}
              aria-valuenow={startSeconds}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  updateStart(startSeconds - 0.1);
                }
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  updateStart(startSeconds + 0.1);
                }
              }}
              onPointerMove={moveFrameDrag}
              onPointerUp={stopFrameDrag}
              onPointerCancel={stopFrameDrag}
            >
              <div
                className="absolute inset-y-1 cursor-grab rounded border-2 border-primary bg-primary/25 shadow-sm active:cursor-grabbing"
                style={{ left: `${frameLeft}%`, width: `${frameWidth}%` }}
                onPointerDown={startFrameDrag}
              />
            </div>
            <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
              <span>Início: {formatVideoTime(startSeconds)}</span>
              <span>Fim: {formatVideoTime(clipEnd)}</span>
            </div>
          </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Duração original: {formatVideoTime(sourceDuration)}. O recorte só aparece para vídeos acima de {clipDuration}s.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Carregando duração do vídeo…</p>
      )}
    </div>
  );
}

export function SponsorForm({
  ad,
  setAd,
  onUpload,
  onUploadStateChange,
  allowMediaRemoval = false,
  videoDurationSeconds = 15,
}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState("");
  const [removeMediaOpen, setRemoveMediaOpen] = useState(false);
  const hasPendingMedia = ad.sourceType === "pending-upload" && Boolean(ad.src);
  const hasPendingImage = hasPendingMedia && ad.mediaType === "image";
  const hasPendingVideo = hasPendingMedia && ad.mediaType === "video";
  const canAdjustImage =
    hasPendingImage ||
    (ad.sourceType === "supabase" && ad.mediaType === "image" && Boolean(ad.src));
  const canAdjustMedia = canAdjustImage || hasPendingVideo;
  const [activeTab, setActiveTab] = useState("data");
  const hadPendingAdjustmentRef = useRef(false);
  const generatedSlugRef = useRef("");

  useEffect(() => {
    const hasPendingAdjustment = hasPendingImage || hasPendingVideo;
    // Open the adjustment view after a new upload, but let the admin freely
    // return to data or media tabs to replace the file before saving.
    if (hasPendingAdjustment && !hadPendingAdjustmentRef.current) {
      setActiveTab("adjustment");
    } else if (!canAdjustMedia && activeTab === "adjustment") {
      setActiveTab("media");
    }
    hadPendingAdjustmentRef.current = hasPendingAdjustment;
  }, [activeTab, canAdjustMedia, hasPendingImage, hasPendingVideo]);

  useEffect(() => {
    const generated = slugifySponsorName(ad.name);
    const current = String(ad.slug || "");

    // An existing record whose slug still matches its name remains in
    // automatic mode when it is opened for editing.
    if (!generatedSlugRef.current && current && current === generated) {
      generatedSlugRef.current = current;
    }

    // Keep an automatic slug in sync with the name, but never overwrite a
    // value intentionally typed by the administrator. The old implementation
    // stored "---" before a name existed, which then blocked auto-generation.
    if (!generated) {
      if (current === generatedSlugRef.current || current === "---") {
        generatedSlugRef.current = "";
        setAd((prev) => ({ ...prev, slug: "" }));
      }
      return;
    }

    if (!current || current === generatedSlugRef.current || current === "---") {
      generatedSlugRef.current = generated;
      if (current !== generated) {
        setAd((prev) => ({ ...prev, slug: generated }));
      }
    }
  }, [ad.name, ad.slug]);

  const handleUpload = async (file) => {
    if (!file) return;

    setUploadError("");
    setUploading(true);
    setProgress(5);
    onUploadStateChange?.(true);
    try {
      await onUpload(file, setAd, setProgress);
      setProgress(100);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "Não foi possível preparar o arquivo",
      );
    } finally {
      setUploading(false);
      onUploadStateChange?.(false);
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="py-4">
      <TabsList
        className={`grid w-full ${canAdjustMedia ? "grid-cols-3" : "grid-cols-2"}`}
        aria-label="Etapas do patrocínio"
      >
        <TabsTrigger value="data">Dados</TabsTrigger>
        <TabsTrigger value="media">
          <span className="sm:hidden">Mídia</span>
          <span className="hidden sm:inline">Mídia e prévia</span>
        </TabsTrigger>
        {canAdjustMedia ? (
          <TabsTrigger value="adjustment">
            <span className="sm:hidden">Ajustar</span>
            <span className="hidden sm:inline">Ajustar mídia</span>
          </TabsTrigger>
        ) : null}
      </TabsList>

      <TabsContent value="data" className="mt-5 space-y-5">
        <div className="space-y-2">
          <Label>Nome</Label>
          <Input
            value={ad.name}
            onChange={(e) =>
              setAd((prev) => ({ ...prev, name: e.target.value }))
            }
          />
        </div>

        <div className="space-y-2">
          <Label>Site do anunciante</Label>
          <Input
            type="url"
            placeholder="https://loja.com.br ou https://instagram.com/perfil"
            value={ad.websiteUrl || ""}
            onChange={(e) =>
              setAd((prev) => ({ ...prev, websiteUrl: e.target.value }))
            }
          />
        </div>

        <div className="space-y-2">
          <Label>Slug</Label>
          <Input
            value={ad.slug || ""}
            onChange={(e) =>
              setAd((prev) => ({ ...prev, slug: e.target.value }))
            }
            placeholder="ex: patrocinador-novo"
            title={ad.slug
              ? "Campo habilitado para edição"
              : "Slug será gerado automaticamente a partir do nome"}
          />
          <p className="text-xs text-muted-foreground">
            {ad.slug
              ? ad.slug === slugifySponsorName(ad.name)
                ? `Gerado do nome: ${ad.slug}`
                : "Slug personalizado. Ele não será alterado ao editar o nome."
              : "Digite o nome para gerar o slug automaticamente."}
          </p>
        </div>

        <div className="space-y-2">
          <Label>Tipo</Label>
          <Select
            value={ad.type === "MASTER" ? "MASTER" : "NORMAL"}
            onValueChange={(value) =>
              setAd((prev) => ({
                ...prev,
                // Radix returns a string. Canonicalize it at the controlled
                // form boundary so editing never persists a legacy/invalid
                // type and changing NORMAL ↔ MASTER is immediately reflected.
                type: value === "MASTER" ? "MASTER" : "NORMAL",
              }))
            }
          >
            <SelectTrigger aria-label="Tipo de patrocínio">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MASTER">MASTER</SelectItem>
              <SelectItem value="NORMAL">NORMAL</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            A alteração entra na próxima volta completa da programação.
          </p>
        </div>
      </TabsContent>

      <TabsContent value="media" className="mt-5 space-y-5">
        <div className="space-y-2">
          <Label>Mídia</Label>
          <Select
            value={ad.mediaType}
            onValueChange={(value) =>
              setAd((prev) => ({ ...prev, mediaType: value }))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="image">Imagem</SelectItem>
              <SelectItem value="video">Vídeo</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>URL da mídia</Label>
          <Input
            placeholder={
              ad.mediaType === "video"
                ? "https://exemplo.com/video.mp4"
                : "https://exemplo.com/imagem.png"
            }
            value={ad.src || ""}
            readOnly={hasPendingMedia}
            onChange={(e) =>
              setAd((prev) => ({
                ...prev,
                src: e.target.value,
                sourceType: "link",
              }))
            }
          />
          {hasPendingMedia ? (
            <p className="text-xs text-muted-foreground">
              Arquivo anexado. Clique em Salvar para enviar esta mídia e
              vinculá-la ao patrocínio.
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label>Upload</Label>
          <FileDropzone
            accept={
              "image/gif,image/jpeg,image/png,image/webp,image/avif,video/webm,video/mp4,video/quicktime,video/x-m4v"
            }
            disabled={uploading}
            onFileSelect={handleUpload}
            title="Arraste a mídia ou clique para enviar"
            description="Imagens são otimizadas para até 1 MB; vídeos de até 15 MB e 40 s."
          />
          <p className="text-xs text-muted-foreground">
            Para vídeos, escolha o trecho com a duração definida em Configurações &gt; Telão antes de salvar.
          </p>
          {uploadError ? (
            <p className="text-xs font-medium text-destructive">
              {uploadError}
            </p>
          ) : null}
          {uploading ? (
            <div className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${Math.max(5, progress)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Preparando mídia… {Math.round(progress)}%
              </p>
            </div>
          ) : null}
        </div>

        {ad.src ? (
          <div className="space-y-3">
            <MediaPreview ad={ad} />
            {allowMediaRemoval ? (
              <AlertDialog open={removeMediaOpen} onOpenChange={setRemoveMediaOpen}>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="outline" className="w-full text-destructive hover:text-destructive">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remover mídia atual
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remover mídia atual?</AlertDialogTitle>
                    <AlertDialogDescription>
                      A mídia será removida do formulário. Envie uma nova antes
                      de salvar o patrocínio para substituir o arquivo atual.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive-hover"
                      onClick={() => {
                        setAd((prev) => ({ ...prev, src: "", sourceType: "link" }));
                        setUploadError("");
                      }}
                    >
                      Remover mídia
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
          </div>
        ) : allowMediaRemoval ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            Mídia removida. Adicione um novo link ou faça outro upload antes de
            salvar.
          </p>
        ) : null}
      </TabsContent>

      {canAdjustImage ? (
        <TabsContent value="adjustment" className="mt-5 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Ajuste da área</Label>
              <Select
                value={ad.imageCrop?.fitMode === "contain" ? "contain" : "cover"}
                onValueChange={(fitMode) =>
                  setAd((prev) => ({
                    ...prev,
                    imageCrop: { ...prev.imageCrop, fitMode },
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cover">Preencher a área</SelectItem>
                  <SelectItem value="contain">Manter imagem inteira</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Em “manter imagem inteira”, nenhuma parte é cortada e a cor de fundo ocupa os espaços restantes.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Formato de exibição</Label>
              <Select
                value={ad.imageCrop?.aspect || "source"}
                onValueChange={(aspect) =>
                  setAd((prev) => ({
                    ...prev,
                    imageCrop: { ...prev.imageCrop, aspect },
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="source">Proporção original</SelectItem>
                  <SelectItem value="landscape">Paisagem 16:9</SelectItem>
                  <SelectItem value="square">Quadrado 1:1</SelectItem>
                  <SelectItem value="portrait">Retrato 9:16</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Escolha o formato antes de posicionar os elementos importantes.
              </p>
            </div>
          </div>
          <ImageCropCanvas ad={ad} setAd={setAd} />
          {ad.imageCrop?.fitMode !== "contain" ? (
          <div className="rounded-lg border border-border bg-muted/20 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <Label htmlFor="image-zoom">Zoom</Label>
              <span className="rounded-md bg-background px-2 py-1 text-xs font-semibold tabular-nums text-muted-foreground">
                {(Number(ad.imageCrop?.zoom) || 1).toFixed(2)}×
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Diminuir zoom"
                onClick={() =>
                  setAd((prev) => ({
                    ...prev,
                    imageCrop: {
                      ...prev.imageCrop,
                      zoom: Number(
                        clamp((Number(prev.imageCrop?.zoom) || 1) - 0.1, 1, 3).toFixed(2),
                      ),
                    },
                  }))
                }
              >
                <Minus />
              </Button>
              <Slider
                id="image-zoom"
                min={1}
                max={3}
                step={0.01}
                value={[clamp(Number(ad.imageCrop?.zoom) || 1, 1, 3)]}
                onValueChange={([zoom]) =>
                  setAd((prev) => ({
                    ...prev,
                    imageCrop: { ...prev.imageCrop, zoom: Number(zoom.toFixed(2)) },
                  }))
                }
                aria-label="Zoom da imagem"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Aumentar zoom"
                onClick={() =>
                  setAd((prev) => ({
                    ...prev,
                    imageCrop: {
                      ...prev.imageCrop,
                      zoom: Number(
                        clamp((Number(prev.imageCrop?.zoom) || 1) + 0.1, 1, 3).toFixed(2),
                      ),
                    },
                  }))
                }
              >
                <Plus />
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-3 w-full text-muted-foreground"
              onClick={() =>
                setAd((prev) => ({
                  ...prev,
                  imageCrop: {
                    ...prev.imageCrop,
                    zoom: 1,
                    x: 50,
                    y: 50,
                  },
                }))
              }
            >
              <RotateCcw />
              Centralizar e restaurar zoom
            </Button>
          </div>
          ) : null}
          <div className="space-y-2">
            <Label>Cor de fundo para transparência</Label>
            <BackgroundColorPicker
              value={ad.imageCrop?.backgroundColor || "#050505"}
              onChange={(backgroundColor) =>
                setAd((prev) => ({
                  ...prev,
                  imageCrop: { ...prev.imageCrop, backgroundColor },
                }))
              }
            />
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Maximize2 className="h-3.5 w-3.5" />
              A prévia mostra exatamente o enquadramento. Ao salvar, a imagem
              será recortada e salva em WebP.
            </p>
          </div>
        </TabsContent>
      ) : null}
      {hasPendingVideo ? (
        <TabsContent value="adjustment" className="mt-5 space-y-5">
          <VideoTrimEditor
            ad={ad}
            setAd={setAd}
            durationSeconds={videoDurationSeconds}
          />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
