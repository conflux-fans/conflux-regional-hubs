CREATE TABLE article_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  region TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT DEFAULT 'active' NOT NULL,
  unsubscribe_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  unsubscribed_at INTEGER
);
CREATE UNIQUE INDEX article_subscribers_region_email_unique ON article_subscribers (region, email);
CREATE UNIQUE INDEX article_subscribers_unsubscribe_token_unique ON article_subscribers (unsubscribe_token);
CREATE INDEX article_subscribers_region_status_idx ON article_subscribers (region, status);

CREATE TABLE article_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  region TEXT NOT NULL,
  article_slug TEXT NOT NULL,
  subscriber_id INTEGER NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_message_id TEXT DEFAULT '' NOT NULL,
  error_message TEXT DEFAULT '' NOT NULL,
  sent_at INTEGER NOT NULL,
  FOREIGN KEY (subscriber_id) REFERENCES article_subscribers(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX article_deliveries_unique ON article_deliveries (region, article_slug, subscriber_id);
CREATE INDEX article_deliveries_region_slug_idx ON article_deliveries (region, article_slug);
