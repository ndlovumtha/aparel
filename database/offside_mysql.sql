-- Offside Apparell Database Export (MySQL / MariaDB / phpMyAdmin compatible)
-- Generated: 2026-12-19T06:37:32.399Z
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `commerce_config` (
  `id` INT NOT NULL,
  `store_name` VARCHAR(191) NOT NULL,
  `currency` VARCHAR(16) NOT NULL,
  `tax_rate_percent` DOUBLE NOT NULL,
  `express_shipping_fee` DOUBLE NOT NULL,
  `standard_shipping_fee` DOUBLE NOT NULL,
  `free_shipping_threshold` DOUBLE NOT NULL,
  `auto_deduct_stock` TINYINT(1) NOT NULL,
  `sync_status` VARCHAR(32) NOT NULL,
  `last_audit_at` VARCHAR(64) NULL,
  `items_count` INT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `customer_profiles` (
  `user_id` VARCHAR(128) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `first_name` VARCHAR(120) NOT NULL,
  `last_name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(64) NOT NULL,
  `club_or_team` VARCHAR(191) NULL,
  `address` VARCHAR(255) NOT NULL,
  `apartment` VARCHAR(120) NULL,
  `city` VARCHAR(120) NOT NULL,
  `country` VARCHAR(120) NOT NULL DEFAULT 'Zimbabwe',
  `updated_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `deleted_products` (
  `product_id` VARCHAR(128) NOT NULL,
  `deleted_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `integration_settings` (
  `key` VARCHAR(128) NOT NULL,
  `value_json` LONGTEXT NOT NULL,
  `updated_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `orders` (
  `order_number` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(128) NOT NULL,
  `order_ref` VARCHAR(128) NOT NULL,
  `order_date` VARCHAR(64) NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `shipping_method` VARCHAR(32) NOT NULL,
  `payment_method` VARCHAR(32) NOT NULL,
  `discount_code` VARCHAR(64) NULL,
  `discount_percentage` DOUBLE NULL,
  `subtotal` DOUBLE NOT NULL,
  `discount_amount` DOUBLE NOT NULL,
  `shipping_amount` DOUBLE NOT NULL,
  `tax_amount` DOUBLE NOT NULL,
  `total` DOUBLE NOT NULL,
  `estimated_delivery` VARCHAR(64) NOT NULL,
  `status` VARCHAR(64) NOT NULL,
  `dispatch_courier` VARCHAR(120) NULL,
  `tracking_number` VARCHAR(120) NULL,
  `dispatch_notes` TEXT NULL,
  `dispatched_at` VARCHAR(64) NULL,
  `stock_deducted` TINYINT(1) NULL,
  `created_at_millis` BIGINT NOT NULL,
  PRIMARY KEY (`order_number`),
  KEY `idx_orders_created_at` (`created_at_millis`),
  KEY `idx_orders_user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_shipping` (
  `order_number` VARCHAR(64) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `first_name` VARCHAR(120) NOT NULL,
  `last_name` VARCHAR(120) NOT NULL,
  `athlete_id` VARCHAR(64) NULL,
  `club_or_team` VARCHAR(191) NULL,
  `address` VARCHAR(255) NOT NULL,
  `apartment` VARCHAR(120) NULL,
  `city` VARCHAR(120) NOT NULL,
  `postal_code` VARCHAR(32) NOT NULL,
  `country` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`order_number`),
  CONSTRAINT `fk_order_shipping_order` FOREIGN KEY (`order_number`) REFERENCES `orders` (`order_number`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_tracking` (
  `order_number` VARCHAR(64) NOT NULL,
  `order_ref` VARCHAR(128) NOT NULL,
  `current_status` VARCHAR(64) NOT NULL,
  `courier` VARCHAR(120) NOT NULL,
  `tracking_number` VARCHAR(120) NOT NULL,
  `order_date` VARCHAR(64) NOT NULL,
  `estimated_delivery` VARCHAR(64) NOT NULL,
  `athlete_name` VARCHAR(191) NOT NULL,
  `athlete_id` VARCHAR(64) NULL,
  `destination` VARCHAR(191) NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `checkpoints_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`order_number`),
  CONSTRAINT `fk_order_tracking_order` FOREIGN KEY (`order_number`) REFERENCES `orders` (`order_number`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paynow_transactions` (
  `reference` VARCHAR(128) NOT NULL,
  `user_id` VARCHAR(128) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `mode` VARCHAR(32) NOT NULL,
  `phone` VARCHAR(64) NULL,
  `amount` DOUBLE NOT NULL,
  `currency` VARCHAR(16) NOT NULL,
  `poll_url` TEXT NOT NULL,
  `redirect_url` TEXT NULL,
  `instructions` TEXT NULL,
  `status` VARCHAR(64) NOT NULL,
  `paid` TINYINT(1) NOT NULL DEFAULT 0,
  `paynow_reference` VARCHAR(128) NULL,
  `consumed` TINYINT(1) NOT NULL DEFAULT 0,
  `order_number` VARCHAR(64) NULL,
  `created_at_millis` BIGINT NOT NULL,
  `updated_at_millis` BIGINT NOT NULL,
  PRIMARY KEY (`reference`),
  KEY `idx_paynow_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `product_patches` (
  `product_id` VARCHAR(128) NOT NULL,
  `patch_json` LONGTEXT NOT NULL,
  `updated_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(128) NOT NULL,
  `sku_code` VARCHAR(128) NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `handle` VARCHAR(191) NOT NULL,
  `tagline` VARCHAR(255) NOT NULL,
  `description` LONGTEXT NOT NULL,
  `price` DOUBLE NOT NULL,
  `compare_at_price` DOUBLE NULL,
  `currency` VARCHAR(16) NOT NULL DEFAULT 'USD',
  `category` VARCHAR(120) NOT NULL,
  `sizing_type` VARCHAR(64) NULL,
  `discipline` VARCHAR(64) NOT NULL DEFAULT 'All',
  `image` TEXT NOT NULL,
  `detail_image` TEXT NULL,
  `sizes_json` LONGTEXT NOT NULL,
  `colors_json` LONGTEXT NOT NULL,
  `in_stock` TINYINT(1) NOT NULL DEFAULT 1,
  `inventory_quantity` INT NOT NULL DEFAULT 0,
  `stock_by_size_json` LONGTEXT NOT NULL,
  `stock_floor` INT NOT NULL DEFAULT 10,
  `stock_ceiling` INT NOT NULL DEFAULT 80,
  `weight_gsm` DOUBLE NOT NULL DEFAULT 145,
  `fabric_specs_json` LONGTEXT NOT NULL,
  `athlete_fit_notes` TEXT NOT NULL,
  `featured` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `updated_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_products_category` (`category`),
  KEY `idx_products_sort` (`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rights_profiles` (
  `id` VARCHAR(128) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `description` TEXT NOT NULL,
  `permissions_json` LONGTEXT NOT NULL,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_rights_profiles_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `schema_meta` (
  `key` VARCHAR(128) NOT NULL,
  `value` VARCHAR(255) NOT NULL,
  `updated_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_alarms` (
  `id` VARCHAR(128) NOT NULL,
  `product_id` VARCHAR(128) NOT NULL,
  `product_title` VARCHAR(191) NOT NULL,
  `alarm_type` VARCHAR(64) NOT NULL,
  `trigger_scope` VARCHAR(32) NOT NULL,
  `size` VARCHAR(32) NULL,
  `current_quantity` INT NOT NULL,
  `threshold` INT NOT NULL,
  `acknowledged` TINYINT(1) NOT NULL DEFAULT 0,
  `recipient_email` VARCHAR(191) NOT NULL,
  `message` TEXT NOT NULL,
  `created_at_millis` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_stock_alarms_created` (`created_at_millis`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `superuser_accounts` (
  `id` VARCHAR(128) NOT NULL,
  `username` VARCHAR(120) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `full_name` VARCHAR(191) NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `salt` VARCHAR(255) NOT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_superuser_username` (`username`),
  UNIQUE KEY `uq_superuser_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_logs` (
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(128) NOT NULL,
  `timestamp` VARCHAR(64) NOT NULL,
  `event` VARCHAR(120) NOT NULL,
  `details` TEXT NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `created_at_millis` BIGINT NOT NULL,
  PRIMARY KEY (`seq`),
  UNIQUE KEY `uq_sync_logs_id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(128) NOT NULL,
  `username` VARCHAR(120) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `full_name` VARCHAR(191) NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `salt` VARCHAR(255) NOT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` VARCHAR(64) NOT NULL,
  `created_by` VARCHAR(128) NULL,
  `permissions_json` LONGTEXT NOT NULL,
  `rights_profile_name` VARCHAR(191) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `woo_order_links` (
  `order_number` VARCHAR(64) NOT NULL,
  `woo_order_id` BIGINT NOT NULL,
  PRIMARY KEY (`order_number`),
  UNIQUE KEY `uq_woo_order_id` (`woo_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `woo_product_links` (
  `local_product_id` VARCHAR(128) NOT NULL,
  `woo_product_id` BIGINT NOT NULL,
  PRIMARY KEY (`local_product_id`),
  UNIQUE KEY `uq_woo_product_id` (`woo_product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Data for commerce_config
REPLACE INTO `commerce_config` (`id`, `store_name`, `currency`, `tax_rate_percent`, `express_shipping_fee`, `standard_shipping_fee`, `free_shipping_threshold`, `auto_deduct_stock`, `sync_status`, `last_audit_at`, `items_count`) VALUES (1, 'Offside Apparell', 'USD', 8, 24, 12, 150, 1, 'synced', '2026-12-19T06:07:11.954Z', 6);

-- Data for integration_settings
REPLACE INTO `integration_settings` (`key`, `value_json`, `updated_at`) VALUES ('woo_sync', '{"autoSyncOrders":true,"lastSyncAt":"2026-12-19T06:30:07.152Z","lastSyncDirection":"pull_products","lastError":null}', '2026-12-19T06:30:07.153Z');

-- Data for products
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1392', 'Black: MAK-EMB-SWT-BLK', 'Makokoba Sweaters', 'makokoba-sweaters', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Sweater-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 1, '2026-12-19T06:30:07.111Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1390', 'MAK-EMB-POL-WHT', 'Makokoba Polo Shirts', 'makokoba-polo-shirts', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 19.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-White-Polo-Shirt.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 2, '2026-12-19T06:30:07.139Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1388', 'MAK-EMB-HD-WHT', 'Makokoba Hoodies', 'makokoba-hoodies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Hoodie-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 3, '2026-12-19T06:30:07.141Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1387', 'WC-1387', 'Bucket Hat Pro', 'product', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 4, '2026-12-19T06:30:07.142Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1386', 'MAK-EMB-CN-WHT', 'Makokoba Crew Neck with Embroidery', 'makokoba-crew-neck-with-embroidery', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Crew-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 5, '2026-12-19T06:30:07.143Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1384', 'MAK-EMB-CAP-WHT-OS', 'Makokoba Caps', 'makokoba-caps', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 10.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Cap-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 10, '{"S":3,"M":3,"L":2,"XL":2}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 6, '2026-12-19T06:30:07.146Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1382', 'MAK-EMB-BN-WHT-OS', 'Makokoba Bucket Hats', 'makokoba-bucket-hats', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 7, '2026-12-19T06:30:07.148Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1381', 'MAK-EMB-BN-MAR-OS', 'Makokoba Beanies', 'makokoba-beanies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-University-Beanies.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 8, '2026-12-19T06:30:07.149Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1359', 'WC-1359', 'Makokoba University Tshirt', 'makokoba-university-tshirt', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 20, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Screenshot-2026-12-03-224224.png', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 9, '2026-12-19T06:30:07.151Z');

-- Data for schema_meta
REPLACE INTO `schema_meta` (`key`, `value`, `updated_at`) VALUES ('migrated_from_json', 'none', '2026-12-19T06:07:11.955Z');

-- Data for sync_logs
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (1, 'log-1797660450664-1f45', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'success', 1797660450673);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (2, 'log-1797660450674-1037', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'success', 1797660450674);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (3, 'log-1797660450675-947c', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'success', 1797660450675);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (4, 'log-1797660450676-1bd0', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'success', 1797660450676);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (5, 'log-1797660450676-98e1', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'success', 1797660450677);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (6, 'log-1797660450677-8a9d', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Caps" from WooCommerce #1384 (10 units).', 'success', 1797660450677);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (7, 'log-1797660450678-84bd', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'success', 1797660450678);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (8, 'log-1797660450679-69c8', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'success', 1797660450679);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (9, 'log-1797660450680-206e', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'success', 1797660450680);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (10, 'log-1797660450681-6984', '06:07:30 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 9 new and updated 0 WooCommerce products (0 skipped).', 'success', 1797660450681);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (11, 'log-1797661797205-642d', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797661797222);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (12, 'log-1797661797224-1b3d', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797661797224);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (13, 'log-1797661797224-be7f', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797661797225);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (14, 'log-1797661797225-f0bc', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797661797225);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (15, 'log-1797661797226-df5e', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797661797226);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (16, 'log-1797661797227-18bc', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797661797228);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (17, 'log-1797661797228-b16b', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797661797229);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (18, 'log-1797661797229-3733', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797661797229);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (19, 'log-1797661797231-5223', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797661797231);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (20, 'log-1797661797232-f2ca', '06:29:57 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797661797232);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (21, 'log-1797661807112-673e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797661807137);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (22, 'log-1797661807139-709c', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797661807140);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (23, 'log-1797661807141-9551', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797661807141);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (24, 'log-1797661807142-b91e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797661807142);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (25, 'log-1797661807143-6e6e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797661807144);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (26, 'log-1797661807147-8358', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797661807147);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (27, 'log-1797661807148-de4c', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797661807148);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (28, 'log-1797661807149-c16f', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797661807149);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (29, 'log-1797661807152-77ad', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797661807152);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (30, 'log-1797661807154-1354', '06:30:07 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797661807167);

-- Data for woo_product_links
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1392', 1392);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1390', 1390);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1388', 1388);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1387', 1387);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1386', 1386);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1384', 1384);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1382', 1382);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1381', 1381);
REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES ('offside-woo-1359', 1359);

SET FOREIGN_KEY_CHECKS = 1;
