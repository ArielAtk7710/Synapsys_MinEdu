-- Esquema SQL para Supabase (SynapSys MINEDU - Bolivia)
-- Copia y pega este script en el SQL Editor de tu proyecto Supabase.

-- 1. Tabla de perfiles con rol ('admin' o 'docente')
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  nombre text not null,
  email text not null,
  rol text not null check (rol in ('admin', 'docente')) default 'docente',
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;

create policy "Usuarios autenticados pueden ver perfiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Usuarios pueden insertar su propio perfil"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Usuarios pueden actualizar su propio perfil"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id);

-- 2. Tabla de cursos y notas subidos desde Excel
create table if not exists public.cursos_notas (
  id bigint generated always as identity primary key,
  docente_id uuid references auth.users on delete cascade not null,
  nombre_curso text not null,
  nivel text not null check (nivel in ('INICIAL', 'PRIMARIA', 'SECUNDARIA')),
  grado text not null,
  paralelo text not null,
  turno text not null default 'MAÑANA',
  gestion text not null default '2026',
  datos_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now(),
  unique (docente_id, nombre_curso)
);

alter table public.cursos_notas enable row level security;

create policy "Docentes gestionan sus propios cursos"
  on public.cursos_notas for all
  to authenticated
  using (auth.uid() = docente_id)
  with check (auth.uid() = docente_id);

create policy "Admins pueden ver todos los cursos"
  on public.cursos_notas for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.rol = 'admin'
    )
  );
