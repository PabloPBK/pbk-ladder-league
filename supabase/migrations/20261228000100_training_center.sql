create table public.training_videos (
 id uuid primary key,
 title text not null check (length(trim(title)) between 1 and 160),
 created_by uuid not null,
 created_at timestamptz not null default now()
);
create table public.training_assignments (
 video_id uuid references public.training_videos(id) not null,
 user_id uuid not null,
 assigned_by uuid not null,
 assigned_at timestamptz not null default now(),
 completed_at timestamptz,
 primary key(video_id,user_id)
);
create index training_by_employee on public.training_assignments(user_id);
alter table public.training_videos enable row level security;
alter table public.training_assignments enable row level security;
revoke all on public.training_videos, public.training_assignments from anon, authenticated, public;
grant select, insert on public.training_videos to service_role;
grant select, insert, update on public.training_assignments to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('staff-training','staff-training',false,524288000,array['video/mp4']);
