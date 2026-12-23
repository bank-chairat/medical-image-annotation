-- Create medical images table
create table if not exists public.medical_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  file_type text not null,
  file_size integer not null,
  image_data text not null, -- Base64 encoded image
  patient_id text,
  patient_name text,
  study_date date,
  modality text,
  body_part text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.medical_images enable row level security;

-- Users can view their own images
create policy "medical_images_select_own"
  on public.medical_images for select
  using (auth.uid() = user_id);

-- Users can insert their own images
create policy "medical_images_insert_own"
  on public.medical_images for insert
  with check (auth.uid() = user_id);

-- Users can update their own images
create policy "medical_images_update_own"
  on public.medical_images for update
  using (auth.uid() = user_id);

-- Users can delete their own images
create policy "medical_images_delete_own"
  on public.medical_images for delete
  using (auth.uid() = user_id);

-- Admins can view all images
create policy "medical_images_select_admin"
  on public.medical_images for select
  using (
    exists (
      select 1 from public.user_profiles
      where id = auth.uid() and role = 'admin'
    )
  );

-- Create index for faster queries
create index if not exists medical_images_user_id_idx on public.medical_images(user_id);
create index if not exists medical_images_created_at_idx on public.medical_images(created_at desc);
