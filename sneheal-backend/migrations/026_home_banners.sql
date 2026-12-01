-- Multi-slide home screen banners (leaves home_screen_images untouched for old app versions)

CREATE TABLE IF NOT EXISTS home_banners (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  banner_key VARCHAR(64) NULL,
  image_url VARCHAR(512) NOT NULL,
  aspect_ratio DECIMAL(6, 3) NULL,
  alt_text VARCHAR(160) NOT NULL DEFAULT '',
  action_url VARCHAR(512) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_home_banners_key (banner_key),
  INDEX idx_home_banners_active (is_active, sort_order, id)
);

INSERT IGNORE INTO home_banners (
  banner_key, image_url, aspect_ratio, alt_text, sort_order, is_active, starts_at, ends_at
)
SELECT
  'default_festive_banner',
  image_url,
  aspect_ratio,
  alt_text,
  1,
  is_active,
  starts_at,
  ends_at
FROM home_screen_images
WHERE image_type = 'festive_banner'
LIMIT 1;
