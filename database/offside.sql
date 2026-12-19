-- Offside Apparell Database Export (MySQL / MariaDB / phpMyAdmin compatible)
-- Generated: 2026-12-19T07:57:11.214Z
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
REPLACE INTO `commerce_config` (`id`, `store_name`, `currency`, `tax_rate_percent`, `express_shipping_fee`, `standard_shipping_fee`, `free_shipping_threshold`, `auto_deduct_stock`, `sync_status`, `last_audit_at`, `items_count`) VALUES (1, 'Offside Apparell', 'USD', 8, 24, 12, 150, 1, 'synced', '2026-12-19T07:15:28.521Z', 6);

-- Data for integration_settings
REPLACE INTO `integration_settings` (`key`, `value_json`, `updated_at`) VALUES ('woo_sync', '{"autoSyncOrders":true,"lastSyncAt":"2026-12-19T07:55:54.664Z","lastSyncDirection":"pull_products","lastError":null}', '2026-12-19T07:55:54.665Z');

-- Data for orders
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1411', 'woo-customer-1411', 'WOO-#1411', 'Dec 11, 2026', '[{"productId":"offside-woo-1390","title":"Makokoba Polo Shirts","price":19.99,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 19.99, 0, 0, 0, 19.99, 'Mon, Dec 14', 'Confirmed', NULL, NULL, NULL, NULL, 1, 1796980639000);
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1410', 'woo-customer-1410', 'WOO-#1410', 'Dec 11, 2026', '[{"productId":"offside-woo-1390","title":"Makokoba Polo Shirts","price":19.99,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 19.99, 0, 0, 0, 19.99, 'Mon, Dec 14', 'Confirmed', NULL, NULL, NULL, NULL, 1, 1796980562000);
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1409', 'woo-customer-1409', 'WOO-#1409', 'Dec 11, 2026', '[{"productId":"offside-woo-1359","title":"Makokoba University Tshirt","price":20,"size":"M","color":"Standard","quantity":3},{"productId":"offside-woo-1382","title":"Makokoba Bucket Hats","price":12.5,"size":"M","color":"Standard","quantity":1},{"productId":"offside-woo-1384","title":"Makokoba Caps","price":10.99,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 83.49, 0, 0, 0, 83.49, 'Mon, Dec 14', 'Preparing Shipment', NULL, NULL, NULL, NULL, 1, 1796980420000);
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1405', 'woo-customer-1405', 'WOO-#1405', 'Dec 11, 2026', '[{"productId":"offside-woo-1381","title":"Makokoba Beanies","price":14.99,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 14.99, 0, 0, 0, 14.99, 'Mon, Dec 14', 'Preparing Shipment', NULL, NULL, NULL, NULL, 1, 1796979759000);
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1401', 'woo-customer-1401', 'WOO-#1401', 'Dec 6, 2026', '[{"productId":"offside-woo-1381","title":"Makokoba Beanies","price":14.99,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 14.99, 0, 0, 0, 14.99, 'Wed, Dec 9', 'Confirmed', NULL, NULL, NULL, NULL, 1, 1796581098000);
REPLACE INTO `orders` (`order_number`, `user_id`, `order_ref`, `order_date`, `items_json`, `shipping_method`, `payment_method`, `discount_code`, `discount_percentage`, `subtotal`, `discount_amount`, `shipping_amount`, `tax_amount`, `total`, `estimated_delivery`, `status`, `dispatch_courier`, `tracking_number`, `dispatch_notes`, `dispatched_at`, `stock_deducted`, `created_at_millis`) VALUES ('WC-1368', 'woo-customer-1368', 'WOO-#1368', 'Dec 4, 2026', '[{"productId":"offside-woo-1359","title":"Makokoba University Tshirt","price":20,"size":"M","color":"Standard","quantity":1}]', 'standard', 'paynow', NULL, NULL, 20, 0, 0, 0, 20, 'Mon, Dec 7', 'Confirmed', NULL, NULL, NULL, NULL, 1, 1796362920000);

-- Data for order_shipping
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1411', 'sabethinvestment@gmail.com', 'Xolani', 'Phiri', NULL, NULL, '2582 Emakhandeni', NULL, 'Bulawayo', '00000', 'ZW', '');
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1410', 'sabethinvestment@gmail.com', 'Xolani', 'Phiri', NULL, NULL, '2582 Emakhandeni', NULL, 'Bulawayo', '00000', 'ZW', '');
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1409', 'sabethinvestment@gmail.com', 'Xolani', 'Phiri', NULL, NULL, '2582 Emakhandeni', NULL, 'Bulawayo', '00000', 'ZW', '');
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1405', 'sabethinvestment@gmail.com', 'Mthabisi', 'Ndlovu', NULL, NULL, '2280 Emakhandeni', NULL, 'Bulawayo', '00000', 'ZW', '');
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1401', 'talentm73@gmail.com', 'Talent', 'Mdlongwa', NULL, NULL, '9763 Formosa Street,Ext 12', 'Soweto', 'Johannesburg', '1818', 'ZA', '+27 8404 66150');
REPLACE INTO `order_shipping` (`order_number`, `email`, `first_name`, `last_name`, `athlete_id`, `club_or_team`, `address`, `apartment`, `city`, `postal_code`, `country`, `phone`) VALUES ('WC-1368', 'blujay1809@gmail.com', 'Mthabisi', 'Ndlovu', NULL, NULL, '2280 Emakhandeni', NULL, 'Bulawayo', '00000', 'ZW', '');

-- Data for order_tracking
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1411', 'WOO-#1411', 'Ordered', 'WooCommerce Dispatch', 'WOO-1411', 'Dec 11, 2026', 'Mon, Dec 14', 'Xolani Phiri', NULL, 'Bulawayo, ZW', '[{"title":"Makokoba Polo Shirts","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 11, 2026","location":"WooCommerce Storefront","description":"Order #1411 synchronized from WooCommerce (Paynow).","completed":true,"active":true},{"step":"Processing","timestamp":"Scheduled","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":false,"active":false},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Mon, Dec 14","location":"Bulawayo, ZW","description":"Delivered to customer address.","completed":false,"active":false}]');
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1410', 'WOO-#1410', 'Ordered', 'WooCommerce Dispatch', 'WOO-1410', 'Dec 11, 2026', 'Mon, Dec 14', 'Xolani Phiri', NULL, 'Bulawayo, ZW', '[{"title":"Makokoba Polo Shirts","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 11, 2026","location":"WooCommerce Storefront","description":"Order #1410 synchronized from WooCommerce (Paynow).","completed":true,"active":true},{"step":"Processing","timestamp":"Scheduled","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":false,"active":false},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Mon, Dec 14","location":"Bulawayo, ZW","description":"Delivered to customer address.","completed":false,"active":false}]');
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1409', 'WOO-#1409', 'Processing', 'WooCommerce Dispatch', 'WOO-1409', 'Dec 11, 2026', 'Mon, Dec 14', 'Xolani Phiri', NULL, 'Bulawayo, ZW', '[{"title":"Makokoba University Tshirt","size":"M","quantity":3},{"title":"Makokoba Bucket Hats","size":"M","quantity":1},{"title":"Makokoba Caps","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 11, 2026","location":"WooCommerce Storefront","description":"Order #1409 synchronized from WooCommerce (Paynow).","completed":true,"active":false},{"step":"Processing","timestamp":"Dec 11, 2026","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":true,"active":true},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Mon, Dec 14","location":"Bulawayo, ZW","description":"Delivered to customer address.","completed":false,"active":false}]');
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1405', 'WOO-#1405', 'Processing', 'WooCommerce Dispatch', 'WOO-1405', 'Dec 11, 2026', 'Mon, Dec 14', 'Mthabisi Ndlovu', NULL, 'Bulawayo, ZW', '[{"title":"Makokoba Beanies","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 11, 2026","location":"WooCommerce Storefront","description":"Order #1405 synchronized from WooCommerce (Paynow).","completed":true,"active":false},{"step":"Processing","timestamp":"Dec 11, 2026","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":true,"active":true},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Mon, Dec 14","location":"Bulawayo, ZW","description":"Delivered to customer address.","completed":false,"active":false}]');
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1401', 'WOO-#1401', 'Ordered', 'WooCommerce Dispatch', 'WOO-1401', 'Dec 6, 2026', 'Wed, Dec 9', 'Talent Mdlongwa', NULL, 'Johannesburg, ZA', '[{"title":"Makokoba Beanies","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 6, 2026","location":"WooCommerce Storefront","description":"Order #1401 synchronized from WooCommerce (Paynow).","completed":true,"active":true},{"step":"Processing","timestamp":"Scheduled","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":false,"active":false},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Wed, Dec 9","location":"Johannesburg, ZA","description":"Delivered to customer address.","completed":false,"active":false}]');
REPLACE INTO `order_tracking` (`order_number`, `order_ref`, `current_status`, `courier`, `tracking_number`, `order_date`, `estimated_delivery`, `athlete_name`, `athlete_id`, `destination`, `items_json`, `checkpoints_json`) VALUES ('WC-1368', 'WOO-#1368', 'Ordered', 'WooCommerce Dispatch', 'WOO-1368', 'Dec 4, 2026', 'Mon, Dec 7', 'Mthabisi Ndlovu', NULL, 'Bulawayo, ZW', '[{"title":"Makokoba University Tshirt","size":"M","quantity":1}]', '[{"step":"Ordered","timestamp":"Dec 4, 2026","location":"WooCommerce Storefront","description":"Order #1368 synchronized from WooCommerce (Paynow).","completed":true,"active":true},{"step":"Processing","timestamp":"Scheduled","location":"Offside Fulfillment Hub","description":"Order queued for warehouse picking & inspection.","completed":false,"active":false},{"step":"Shipped","timestamp":"Pending Dispatch","location":"Courier Network","description":"Handed over to courier carrier.","completed":false,"active":false},{"step":"Delivered","timestamp":"Estimated Mon, Dec 7","location":"Bulawayo, ZW","description":"Delivered to customer address.","completed":false,"active":false}]');

-- Data for products
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1392', 'Black: MAK-EMB-SWT-BLK', 'Makokoba Sweaters', 'makokoba-sweaters', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Sweater-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 1, '2026-12-19T07:55:54.638Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1390', 'MAK-EMB-POL-WHT', 'Makokoba Polo Shirts', 'makokoba-polo-shirts', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 19.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-White-Polo-Shirt.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 2, '2026-12-19T07:55:54.657Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1388', 'MAK-EMB-HD-WHT', 'Makokoba Hoodies', 'makokoba-hoodies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Hoodie-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 3, '2026-12-19T07:55:54.658Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1387', 'WC-1387', 'Bucket Hat Pro', 'product', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 4, '2026-12-19T07:55:54.659Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1386', 'MAK-EMB-CN-WHT', 'Makokoba Crew Neck with Embroidery', 'makokoba-crew-neck-with-embroidery', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Crew-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 5, '2026-12-19T07:55:54.660Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1384', 'MAK-EMB-CAP-WHT-OS', 'Makokoba Caps', 'makokoba-caps', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 10.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Cap-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 10, '{"S":3,"M":3,"L":2,"XL":2}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 6, '2026-12-19T07:55:54.661Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1382', 'MAK-EMB-BN-WHT-OS', 'Makokoba Bucket Hats', 'makokoba-bucket-hats', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 7, '2026-12-19T07:55:54.662Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1381', 'MAK-EMB-BN-MAR-OS', 'Makokoba Beanies', 'makokoba-beanies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-University-Beanies.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 8, '2026-12-19T07:55:54.663Z');
REPLACE INTO `products` (`id`, `sku_code`, `title`, `handle`, `tagline`, `description`, `price`, `compare_at_price`, `currency`, `category`, `sizing_type`, `discipline`, `image`, `detail_image`, `sizes_json`, `colors_json`, `in_stock`, `inventory_quantity`, `stock_by_size_json`, `stock_floor`, `stock_ceiling`, `weight_gsm`, `fabric_specs_json`, `athlete_fit_notes`, `featured`, `sort_order`, `updated_at`) VALUES ('offside-woo-1359', 'WC-1359', 'Makokoba University Tshirt', 'makokoba-university-tshirt', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 20, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Screenshot-2026-12-03-224224.png', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 9, '2026-12-19T07:55:54.664Z');

-- Data for schema_meta
REPLACE INTO `schema_meta` (`key`, `value`, `updated_at`) VALUES ('migrated_from_json', 'none', '2026-12-19T06:07:11.955Z');

-- Data for sync_logs
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (28, 'log-1797661807149-c16f', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797661807149);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (29, 'log-1797661807152-77ad', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797661807152);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (30, 'log-1797661807154-1354', '06:30:07 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797661807167);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (31, 'log-1797662280978-494e', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797662280994);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (32, 'log-1797662280995-e53f', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797662280995);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (33, 'log-1797662280996-afae', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797662280996);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (34, 'log-1797662280997-8c75', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797662280997);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (35, 'log-1797662280998-58c9', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797662280998);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (36, 'log-1797662280999-8af4', '06:38:00 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797662280999);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (37, 'log-1797662281000-47e2', '06:38:01 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797662281000);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (38, 'log-1797662281000-c21d', '06:38:01 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797662281000);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (39, 'log-1797662281002-58b1', '06:38:01 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797662281002);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (40, 'log-1797662281003-3a94', '06:38:01 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797662281003);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (41, 'log-1797664538668-53e5', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'success', 1797664538684);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (42, 'log-1797664538685-0f29', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'success', 1797664538686);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (43, 'log-1797664538686-55d7', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'success', 1797664538686);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (44, 'log-1797664538687-387a', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'success', 1797664538687);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (45, 'log-1797664538688-b8a8', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'success', 1797664538688);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (46, 'log-1797664538688-087d', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Caps" from WooCommerce #1384 (10 units).', 'success', 1797664538689);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (47, 'log-1797664538689-de98', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'success', 1797664538690);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (48, 'log-1797664538690-6cfb', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'success', 1797664538690);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (49, 'log-1797664538691-590d', '07:15:38 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'success', 1797664538691);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (50, 'log-1797664538692-0c8c', '07:15:38 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 9 new and updated 0 WooCommerce products (0 skipped).', 'success', 1797664538692);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (51, 'log-1797664610972-cb91', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1411 as WC-1411 ($19.99).', 'success', 1797664610972);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (52, 'log-1797664610973-1fa2', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1410 as WC-1410 ($19.99).', 'success', 1797664610973);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (53, 'log-1797664610974-3c57', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1409 as WC-1409 ($83.49).', 'success', 1797664610974);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (54, 'log-1797664610975-54a6', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1405 as WC-1405 ($14.99).', 'success', 1797664610975);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (55, 'log-1797664610976-836c', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1401 as WC-1401 ($14.99).', 'success', 1797664610976);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (56, 'log-1797664610977-50a7', '07:16:50 AM', 'WOO_ORDER_IMPORTED', '@ndlovumtha imported WooCommerce Order #1368 as WC-1368 ($20).', 'success', 1797664610977);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (57, 'log-1797664610978-f93f', '07:16:50 AM', 'WOO_PULL_ORDERS', '@ndlovumtha: Synced 6 new and 0 updated orders from WooCommerce.', 'success', 1797664610978);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (58, 'log-1797665066140-b61e', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797665066158);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (59, 'log-1797665066159-143d', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797665066159);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (60, 'log-1797665066160-3b68', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797665066160);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (61, 'log-1797665066160-22f6', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797665066161);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (62, 'log-1797665066161-dfa0', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797665066162);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (63, 'log-1797665066162-9340', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797665066163);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (64, 'log-1797665066163-828f', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797665066164);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (65, 'log-1797665066164-3757', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797665066164);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (66, 'log-1797665066165-c1bf', '07:24:26 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797665066165);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (67, 'log-1797665066166-0978', '07:24:26 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797665066166);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (68, 'log-1797665137505-d051', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797665137522);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (69, 'log-1797665137524-46a0', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797665137524);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (70, 'log-1797665137525-a0f7', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797665137526);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (71, 'log-1797665137526-f921', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797665137527);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (72, 'log-1797665137527-78f0', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797665137528);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (73, 'log-1797665137529-0cab', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797665137529);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (74, 'log-1797665137530-f419', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797665137530);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (75, 'log-1797665137531-06db', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797665137531);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (76, 'log-1797665137532-c5d0', '07:25:37 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797665137532);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (77, 'log-1797665137567-da04', '07:25:37 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797665137567);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (78, 'log-1797665449797-4932', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797665449818);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (79, 'log-1797665449819-c82d', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797665449820);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (80, 'log-1797665449820-a6b0', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797665449820);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (81, 'log-1797665449821-7131', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797665449821);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (82, 'log-1797665449822-5892', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797665449822);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (83, 'log-1797665449823-157c', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797665449823);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (84, 'log-1797665449824-cccc', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797665449824);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (85, 'log-1797665449825-2548', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797665449825);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (86, 'log-1797665449826-2a76', '07:30:49 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797665449826);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (87, 'log-1797665449827-2945', '07:30:49 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797665449827);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (88, 'log-1797665654128-4520', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797665654129);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (89, 'log-1797665654130-7235', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797665654130);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (90, 'log-1797665654131-c145', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797665654131);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (91, 'log-1797665654132-a0ef', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797665654132);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (92, 'log-1797665654133-a33f', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797665654133);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (93, 'log-1797665654134-24e5', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797665654134);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (94, 'log-1797665654135-3e04', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797665654136);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (95, 'log-1797665654136-5d59', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797665654136);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (96, 'log-1797665654138-a9d1', '07:34:14 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797665654138);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (97, 'log-1797665654139-b1a5', '07:34:14 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797665654139);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (98, 'log-1797665665872-143b', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797665665892);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (99, 'log-1797665665893-ff8a', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797665665894);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (100, 'log-1797665665894-22a6', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797665665894);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (101, 'log-1797665665895-835d', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797665665895);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (102, 'log-1797665665896-1155', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797665665897);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (103, 'log-1797665665898-07df', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797665665898);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (104, 'log-1797665665899-8698', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797665665899);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (105, 'log-1797665665900-39e3', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797665665900);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (106, 'log-1797665665901-a9f8', '07:34:25 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797665665901);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (107, 'log-1797665665902-9f29', '07:34:25 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797665665903);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (108, 'log-1797666069001-534b', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797666069017);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (109, 'log-1797666069018-2fb1', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797666069018);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (110, 'log-1797666069019-1c7a', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797666069019);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (111, 'log-1797666069020-8874', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797666069020);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (112, 'log-1797666069021-4e68', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797666069021);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (113, 'log-1797666069022-a079', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797666069022);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (114, 'log-1797666069023-5815', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797666069023);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (115, 'log-1797666069024-bf1f', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797666069024);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (116, 'log-1797666069025-6e79', '07:41:09 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797666069025);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (117, 'log-1797666069026-204e', '07:41:09 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797666069026);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (118, 'log-1797666954638-40ab', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797666954655);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (119, 'log-1797666954657-7c5c', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797666954657);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (120, 'log-1797666954658-1a7f', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797666954658);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (121, 'log-1797666954659-98b5', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797666954659);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (122, 'log-1797666954660-1359', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797666954660);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (123, 'log-1797666954661-4a06', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797666954661);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (124, 'log-1797666954662-c229', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797666954662);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (125, 'log-1797666954663-a212', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797666954663);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (126, 'log-1797666954664-cc16', '07:55:54 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797666954664);
REPLACE INTO `sync_logs` (`seq`, `id`, `timestamp`, `event`, `details`, `status`, `created_at_millis`) VALUES (127, 'log-1797666954665-7464', '07:55:54 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797666954665);

-- Data for woo_order_links
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1411', 1411);
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1410', 1410);
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1409', 1409);
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1405', 1405);
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1401', 1401);
REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES ('WC-1368', 1368);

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
