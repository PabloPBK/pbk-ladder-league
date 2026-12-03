alter table public.social_events
  add column image_path text,
  add column image_alt text not null default '' check (char_length(image_alt) <= 200);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-event-images', 'social-event-images', false, 3145728,
  array['image/jpeg', 'image/png', 'image/webp']);
