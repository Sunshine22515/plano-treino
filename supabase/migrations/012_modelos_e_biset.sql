-- Modelos de treino e bi-set. Rode uma vez no SQL Editor do Supabase, depois da 011.

-- 1. MODELOS
-- Uma planilha inteira guardada com um nome ("Iniciante ABC", "Hipertrofia 4x") para aplicar em qualquer aluno.
-- Os exercícios ficam numa lista em JSON: dia, nome, séries, reps, RIR, descanso, ordem e bi-set.
create table public.modelos_treino (
  id bigint generated always as identity primary key,
  nome text not null check (char_length(btrim(nome)) between 2 and 60),
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 200),
  criado_em timestamptz not null default now()
);

-- O mesmo nome não pode ser usado em dois modelos, nem com maiúsculas diferentes.
create unique index modelos_treino_nome_unico on public.modelos_treino (lower(btrim(nome)));

revoke all on table public.modelos_treino from anon, authenticated;
grant select, insert, update, delete on table public.modelos_treino to authenticated;
alter table public.modelos_treino enable row level security;

-- Só o admin monta planilhas, então só ele vê e mexe nos modelos.
create policy "Admin vê os modelos"
on public.modelos_treino for select
to authenticated
using ((select public.eh_admin()));

create policy "Admin cria modelos"
on public.modelos_treino for insert
to authenticated
with check ((select public.eh_admin()));

create policy "Admin edita modelos"
on public.modelos_treino for update
to authenticated
using ((select public.eh_admin()))
with check ((select public.eh_admin()));

create policy "Admin apaga modelos"
on public.modelos_treino for delete
to authenticated
using ((select public.eh_admin()));

-- 2. BI-SET
-- Marca que o exercício é feito em sequência com o de cima, sem descanso entre os dois.
-- As permissões da planilha já valem para a coluna nova: o aluno só lê, o admin edita.
alter table public.plano_exercicios
  add column junto_com_anterior boolean not null default false;
