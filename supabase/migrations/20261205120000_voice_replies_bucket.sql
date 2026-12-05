-- Public bucket for the AI's spoken replies to WhatsApp voice notes.
-- The chat edge function uploads with the service role; WhatsApp fetches the file by public URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-replies', 'voice-replies', true, 5242880,
  array['audio/ogg', 'audio/opus', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/webm'])
on conflict (id) do nothing;

drop policy if exists "voice replies are public" on storage.objects;
create policy "voice replies are public" on storage.objects
  for select using (bucket_id = 'voice-replies');
