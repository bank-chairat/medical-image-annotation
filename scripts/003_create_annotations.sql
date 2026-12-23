-- Create annotations table
create table if not exists public.annotations (
  id uuid primary key default gen_random_uuid(),
  image_id uuid not null references public.medical_images(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  annotation_data jsonb not null, -- Store the full annotation state
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.annotations enable row level security;

-- Users can view annotations for images they own
create policy "annotations_select_own"
  on public.annotations for select
  using (
    exists (
      select 1 from public.medical_images
      where id = image_id and user_id = auth.uid()
    )
  );

-- Users can insert annotations for images they own
create policy "annotations_insert_own"
  on public.annotations for insert
  with check (
    exists (
      select 1 from public.medical_images
      where id = image_id and user_id = auth.uid()
    )
  );

-- Users can update their own annotations
create policy "annotations_update_own"
  on public.annotations for update
  using (auth.uid() = user_id);

-- Users can delete their own annotations
create policy "annotations_delete_own"
  on public.annotations for delete
  using (auth.uid() = user_id);

-- Create index for faster queries
create index if not exists annotations_image_id_idx on public.annotations(image_id);
create index if not exists annotations_user_id_idx on public.annotations(user_id);
