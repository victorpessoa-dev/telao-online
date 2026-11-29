import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getUploadedMediaPath,
  getMediaOptimizationSummary,
  IMAGE_OPTIMIZATION_THRESHOLD_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_SIZE_BYTES,
  sanitizeFileName,
  validateFinalMediaFile,
  validateMediaFile,
  validateVideoForUpload,
  getVideoDurationSeconds,
  prepareMediaForUpload,
} from "@/services/supabase/upload";

const videoFile = (size = 1_024) => ({
  name: "test.mp4",
  size,
  type: "video/mp4",
});

function mockVideoMetadata({ duration, fails = false }) {
  const createElement = document.createElement.bind(document);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-video");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(document, "createElement").mockImplementation((tagName) => {
    if (tagName !== "video") return createElement(tagName);

    const video = { duration, load: vi.fn(), removeAttribute: vi.fn() };
    Object.defineProperty(video, "src", {
      set() {
        queueMicrotask(() => {
          if (fails) video.onerror?.();
          else video.onloadedmetadata?.();
        });
      },
    });
    return video;
  });
}

afterEach(() => vi.restoreAllMocks());

describe("media upload validation", () => {
  it("sanitizes filenames for storage paths", () => {
    expect(sanitizeFileName("Logo São José 2026.PNG")).toBe("logo-sao-jose-2026.png");
  });

  it("accepts allowed media files and rejects unsupported types", () => {
    expect(() => validateMediaFile({ size: 1_024, type: "video/quicktime" })).not.toThrow();
    expect(() => validateMediaFile({ size: 1_024, type: "application/pdf" })).toThrow(
      "Tipo de arquivo não permitido",
    );
  });

  it("enforces the final image and video budgets", () => {
    expect(() => validateFinalMediaFile({ size: MAX_IMAGE_SIZE_BYTES + 1, type: "image/webp" })).toThrow("1 MB");
    expect(() => validateFinalMediaFile({ size: MAX_VIDEO_SIZE_BYTES + 1, type: "video/mp4" })).toThrow("15 MB");
  });

  it("exposes the configured video limit and image optimization threshold", () => {
    expect(MAX_VIDEO_DURATION_SECONDS).toBe(40);
    expect(IMAGE_OPTIMIZATION_THRESHOLD_BYTES).toBe(MAX_IMAGE_SIZE_BYTES / 2);
  });

  it("reports actual size reduction and only extracts paths from its storage bucket", () => {
    expect(getMediaOptimizationSummary({ size: 5_000_000 }, { size: 2_000_000 })).toMatchObject({ reduction: 60 });
    expect(getUploadedMediaPath("https://project.supabase.co/storage/v1/object/public/telao-online-midia/sponsors/video%20teste.mp4")).toBe("sponsors/video teste.mp4");
    expect(getUploadedMediaPath("https://youtube.com/watch?v=abc")).toBe("");
  });
});

describe("video duration validation", () => {
  it("reads browser metadata without a real video fixture", async () => {
    mockVideoMetadata({ duration: 20 });
    await expect(getVideoDurationSeconds(videoFile())).resolves.toBe(20);
  });

  it("rejects videos beyond the configured duration", async () => {
    mockVideoMetadata({ duration: MAX_VIDEO_DURATION_SECONDS + 1 });
    await expect(validateVideoForUpload(videoFile())).rejects.toThrow("Vídeo maior que 40s");
  });

  it("surfaces unreadable video metadata", async () => {
    mockVideoMetadata({ fails: true });
    await expect(getVideoDurationSeconds(videoFile())).rejects.toThrow("Não foi possível ler a duração");
  });
});

describe("media preparation", () => {
  it("validates video metadata and reports progress", async () => {
    mockVideoMetadata({ duration: 15 });
    const onProgress = vi.fn();
    const file = videoFile();

    await expect(prepareMediaForUpload(file, onProgress)).resolves.toBe(file);
    expect(onProgress).toHaveBeenCalledWith(90);
    expect(onProgress).toHaveBeenLastCalledWith(96);
  });

  it("passes small images through while enforcing their final size budget", async () => {
    const image = { name: "test.jpg", size: 100_000, type: "image/jpeg" };
    await expect(prepareMediaForUpload(image)).resolves.toBe(image);
  });

  it("rejects oversized videos before reading metadata", async () => {
    await expect(prepareMediaForUpload(videoFile(MAX_VIDEO_SIZE_BYTES + 1))).rejects.toThrow("15 MB");
  });
});
