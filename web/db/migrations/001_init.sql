-- 001: public tracker copy. Holds ONLY what the search page needs: no address, no phone.
CREATE TABLE tracker_events (
  slug      VARCHAR(160) NOT NULL PRIMARY KEY,
  name      VARCHAR(150) NOT NULL,
  synced_at DATETIME     NOT NULL
);

CREATE TABLE tracker_rows (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_slug   VARCHAR(160) NOT NULL,
  ref_id       INT UNSIGNED NOT NULL,      -- recipients.id on the on-prem dashboard
  display_name VARCHAR(80)  NOT NULL,      -- masked: "Merlo Q."
  name_key     VARCHAR(160) NOT NULL,      -- lowercase, no accents, single spaces; used for search only
  tracking_no  VARCHAR(60)  NULL,
  status       VARCHAR(20)  NOT NULL,
  items        JSON         NULL,
  UNIQUE KEY uq_tracker_event_ref (event_slug, ref_id),
  INDEX idx_tracker_tracking (tracking_no)
);
