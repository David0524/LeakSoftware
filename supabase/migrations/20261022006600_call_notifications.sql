-- Missed calls and voicemails notify the team (owner, 2026-12-21), once per call: a call that
-- ends in a voicemail notifies as a voicemail, not also as a missed call. The server claims the
-- call's one notification by setting notified_at where it's still empty (texting.ts). Server
-- only: call_log has no client-writable columns (write role none), so nothing to grant.

alter table public.call_log add column notified_at timestamptz;
