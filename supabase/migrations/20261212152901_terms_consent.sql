begin;

-- Aceptación de términos: una fila por usuario y versión. El usuario autenticado
-- solo puede insertar y leer las suyas. No hay políticas de update ni delete.
-- El borrado de cuenta sigue en cascada desde auth.users (el dueño de la tabla).

create table public.terms_consent (
    user_id uuid not null references auth.users (id) on delete cascade,
    terms_version text not null,
    accepted_at timestamptz not null,
    primary key (user_id, terms_version),
    constraint terms_consent_version_format check (
        char_length(terms_version) between 5 and 32
        and terms_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'
    )
);

create index terms_consent_user_accepted_at_idx
    on public.terms_consent (user_id, accepted_at desc);

alter table public.terms_consent enable row level security;
revoke all on public.terms_consent from public, anon, authenticated, service_role;
grant select, insert on public.terms_consent to authenticated;

create policy own_select on public.terms_consent for select to authenticated
    using (user_id = (select auth.uid()));

create policy own_insert on public.terms_consent for insert to authenticated
    with check (user_id = (select auth.uid()));

create function public.reject_terms_consent_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    raise exception 'terms_consent records are immutable' using errcode = '55000';
end;
$$;

revoke all on function public.reject_terms_consent_update() from public, anon, authenticated;

create trigger terms_consent_reject_update
    before update on public.terms_consent
    for each row execute function public.reject_terms_consent_update();

commit;
