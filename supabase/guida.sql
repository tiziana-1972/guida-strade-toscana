-- Guida delle strade della Toscana: tabelle, permessi e archivio foto.
-- Si incolla tutto nel SQL Editor di Supabase e si preme Run. Si può rieseguire senza danni.
-- Tutti i nomi cominciano con "guida_", così si riconoscono subito.

create table if not exists public.guida_visite (
  utente  uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  v       text    not null check (length(v) <= 40),
  strada  text    not null check (length(strada) <= 60),
  t       bigint  not null,                       -- quando, in millisecondi
  modo    text    not null check (modo in ('gps', 'mano')),
  nota    text    not null default '' check (length(nota) <= 5000),
  agg     bigint  not null,                       -- ultima modifica, in millisecondi
  tolta   boolean not null default false,
  primary key (utente, v)
);

create table if not exists public.guida_foto (
  utente  uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id      uuid    not null,
  v       text    not null check (length(v) <= 40),
  strada  text    not null check (length(strada) <= 60),
  creata  bigint  not null,
  primary key (utente, id)
);

-- Ogni persona vede e modifica solo le proprie righe.
alter table public.guida_visite enable row level security;
alter table public.guida_foto   enable row level security;
revoke all on public.guida_visite, public.guida_foto from anon;
grant select, insert, update, delete on public.guida_visite, public.guida_foto to authenticated;

drop policy if exists "guida: solo le mie visite" on public.guida_visite;
create policy "guida: solo le mie visite" on public.guida_visite for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));

drop policy if exists "guida: solo le mie foto" on public.guida_foto;
create policy "guida: solo le mie foto" on public.guida_foto for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));

-- Archivio foto privato: ogni persona ha la sua cartella, con il proprio codice utente come nome.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guida-foto', 'guida-foto', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];

drop policy if exists "guida: solo la mia cartella" on storage.objects;
create policy "guida: solo la mia cartella" on storage.objects for all to authenticated
  using      (bucket_id = 'guida-foto' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'guida-foto' and (storage.foldername(name))[1] = (select auth.uid())::text);
