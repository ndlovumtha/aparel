-- Offside Apparell Database Export (MySQL / MariaDB / phpMyAdmin compatible)
-- Generated: 2026-12-23T07:14:05.992Z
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

CREATE TABLE IF NOT EXISTS `invoices` (
  `invoice_number` VARCHAR(64) NOT NULL,
  `order_number` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(128) NOT NULL,
  `order_ref` VARCHAR(128) NOT NULL,
  `issue_date` VARCHAR(64) NOT NULL,
  `store_name` VARCHAR(191) NOT NULL,
  `currency` VARCHAR(16) NOT NULL,
  `customer_name` VARCHAR(191) NOT NULL,
  `destination` VARCHAR(191) NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `shipping_method` VARCHAR(32) NOT NULL,
  `payment_method` VARCHAR(32) NOT NULL,
  `discount_code` VARCHAR(64) NULL,
  `discount_percentage` DOUBLE NULL,
  `tax_rate_percent` DOUBLE NULL,
  `subtotal` DOUBLE NOT NULL,
  `discount_amount` DOUBLE NOT NULL,
  `shipping_amount` DOUBLE NOT NULL,
  `tax_amount` DOUBLE NOT NULL,
  `total` DOUBLE NOT NULL,
  `estimated_delivery` VARCHAR(64) NOT NULL,
  `payment_status` VARCHAR(32) NOT NULL,
  `order_status` VARCHAR(64) NOT NULL,
  `dispatch_courier` VARCHAR(120) NULL,
  `tracking_number` VARCHAR(120) NULL,
  `created_at_millis` BIGINT NOT NULL,
  `updated_at_millis` BIGINT NOT NULL,
  PRIMARY KEY (`invoice_number`),
  UNIQUE KEY `uq_invoices_order_number` (`order_number`),
  KEY `idx_invoices_user_id` (`user_id`),
  CONSTRAINT `fk_invoices_order` FOREIGN KEY (`order_number`) REFERENCES `orders` (`order_number`) ON DELETE CASCADE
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

CREATE TABLE IF NOT EXISTS `promotions` (
  `id` VARCHAR(128) NOT NULL,
  `badge` VARCHAR(120) NOT NULL,
  `tagline` VARCHAR(160) NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `description` TEXT NOT NULL,
  `promo_code` VARCHAR(64) NOT NULL,
  `discount_value` VARCHAR(64) NOT NULL,
  `discount_percent` DOUBLE NOT NULL DEFAULT 0,
  `valid_until` VARCHAR(160) NOT NULL,
  `image` TEXT NOT NULL,
  `highlight_pill` VARCHAR(120) NOT NULL,
  `category_link` VARCHAR(120) NOT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` VARCHAR(64) NULL,
  `updated_at` VARCHAR(64) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_promotions_sort` (`sort_order`)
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
REPLACE INTO `commerce_config` (`id`, `store_name`, `currency`, `tax_rate_percent`, `express_shipping_fee`, `standard_shipping_fee`, `free_shipping_threshold`, `auto_deduct_stock`, `sync_status`, `last_audit_at`, `items_count`) VALUES (1, 'Offside Apparell', 'USD', 8, 24, 12, 150, 1, 'synced', '2026-12-23T07:14:05.990Z', 0);

-- Data for integration_settings
REPLACE INTO `integration_settings` (`key`, `value_json`, `updated_at`) VALUES ('woo_sync', '{"autoSyncOrders":true,"lastSyncAt":null,"lastSyncDirection":null,"lastError":null}', '2026-12-23T07:14:05.991Z');

-- Data for schema_meta
REPLACE INTO `schema_meta` (`key`, `value`, `updated_at`) VALUES ('migrated_from_json', 'none', '2026-12-23T07:14:05.991Z');

SET FOREIGN_KEY_CHECKS = 1;
