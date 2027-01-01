export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

const MAX_UPLOAD_BYTES = 4_200_000;

function isValidImageFile(file: File): boolean {
  if (file.type && file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

function toJpegFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").trim() || "foto";
  return `${base}.jpg`;
}

/**
 * Mengompres dan mengecilkan foto di sisi client menggunakan HTML <canvas>
 * agar ukuran file aman di bawah batas 4,5 MB Vercel sebelum dikirim ke API Vision.
 */
export async function compressImageForUpload(
  file: File,
  options?: CompressImageOptions
): Promise<File> {
  if (!file || !isValidImageFile(file)) {
    throw new Error("File harus berupa gambar (JPG, PNG, atau WebP).");
  }

  const maxDimension = options?.maxDimension ?? 1280;
  const quality = options?.quality ?? 0.72;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error("Gagal membuka foto. Pastikan file gambar tidak rusak."));
      image.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) {
      throw new Error("Ukuran foto tidak terbaca. Coba pilih foto lain.");
    }

    const longestSide = Math.max(srcWidth, srcHeight);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser gagal menyiapkan kompresi foto.");
    }

    // Beri latar putih agar PNG/WebP transparan tidak menghitam saat diubah ke JPEG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );

    if (!blob) {
      throw new Error("Gagal mengompres foto. Coba ambil ulang foto yang lebih jelas.");
    }

    const finalFile =
      scale === 1 &&
      file.type === "image/jpeg" &&
      blob.size >= file.size &&
      file.size <= MAX_UPLOAD_BYTES
        ? file
        : new File([blob], toJpegFileName(file.name), {
            type: "image/jpeg",
            lastModified: Date.now(),
          });

    if (finalFile.size > MAX_UPLOAD_BYTES) {
      throw new Error(
        "Ukuran foto terlalu besar, coba foto ulang dengan jarak sedikit lebih jauh."
      );
    }

    return finalFile;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Membaca response text secara aman sebelum JSON.parse agar error HTML/plain text
 * (seperti HTTP 413 Request Entity Too Large atau 500 dari Vercel) tidak memicu error JSON mentah.
 */
export async function parseVisionApiResponse<T extends Record<string, unknown>>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const raw = await res.text();
  let parsed: (T & { error?: unknown }) | null = null;

  if (raw.trim()) {
    try {
      parsed = JSON.parse(raw) as T & { error?: unknown };
    } catch {
      parsed = null;
    }
  }

  if (
    res.status === 413 ||
    /request entity too large|payload too large|body exceeded|function_payload_too_large/i.test(
      raw
    )
  ) {
    throw new Error(
      "Ukuran foto terlalu besar, coba foto ulang dengan jarak sedikit lebih jauh."
    );
  }

  if (!res.ok) {
    const serverMsg =
      parsed && typeof parsed.error === "string" && parsed.error.trim()
        ? parsed.error.trim()
        : fallbackError;
    throw new Error(serverMsg);
  }

  if (!parsed) {
    throw new Error(fallbackError);
  }

  return parsed;
}
