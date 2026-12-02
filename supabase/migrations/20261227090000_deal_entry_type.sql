-- 33.1 Quick entries in a deal's history: one more kind of entry, "Jiné"
-- (other), next to note, call, meeting and e-mail. In its own migration, so
-- the new value is committed before anything uses it. Additive.

alter type public.contact_activity_type add value if not exists 'other';
