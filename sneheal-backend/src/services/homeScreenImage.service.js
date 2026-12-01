const homeScreenImageRepo = require('../repositories/homeScreenImage.repository');

const ALLOWED_IMAGE_HOSTS = new Set(['res.cloudinary.com']);

const isSafeImageUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && ALLOWED_IMAGE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
};

const normalizeAspectRatio = (value) =>
  value != null && Number.isFinite(value) && value > 0 ? value : null;

const trackLatestUpdatedAt = (current, rowUpdatedAt) => {
  if (!rowUpdatedAt) return current;
  const iso = new Date(rowUpdatedAt).toISOString();
  return !current || iso > current ? iso : current;
};

const listForHome = async () => {
  const [imageRows, bannerRows] = await Promise.all([
    homeScreenImageRepo.findActive(),
    homeScreenImageRepo.findActiveBanners().catch((err) => {
      // Keep /api/home/images working even if home_banners hasn't been migrated yet
      if (err && err.code === 'ER_NO_SUCH_TABLE') return [];
      throw err;
    }),
  ]);

  const images = {};
  const banners = [];
  let updatedAt = null;

  for (const row of imageRows) {
    const mapped = homeScreenImageRepo.mapRow(row);
    if (!isSafeImageUrl(mapped.imageUrl)) {
      continue;
    }

    images[mapped.imageType] = {
      imageUrl: mapped.imageUrl,
      aspectRatio: normalizeAspectRatio(mapped.aspectRatio),
      altText: mapped.altText,
    };

    updatedAt = trackLatestUpdatedAt(updatedAt, row.updated_at);
  }

  for (const row of bannerRows) {
    const mapped = homeScreenImageRepo.mapBannerRow(row);
    if (!isSafeImageUrl(mapped.imageUrl)) {
      continue;
    }

    banners.push({
      id: mapped.id,
      imageUrl: mapped.imageUrl,
      aspectRatio: normalizeAspectRatio(mapped.aspectRatio),
      altText: mapped.altText,
      actionUrl: mapped.actionUrl,
    });

    updatedAt = trackLatestUpdatedAt(updatedAt, row.updated_at);
  }

  // Fallback to legacy festive_banner if home_banners has no active rows
  if (banners.length === 0 && images.festive_banner) {
    banners.push({
      id: 'festive_banner',
      ...images.festive_banner,
      actionUrl: null,
    });
  }

  return { updatedAt, images, banners };
};

module.exports = { listForHome };
