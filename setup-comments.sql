-- شغّل هذا النص مرة واحدة من Supabase > SQL Editor > New query.
-- يفعل RLS: الزوار يقرؤون التعليقات الموافق عليها فقط، ويرسلون تعليقات غير موافق عليها.
alter table public.comments enable row level security;

drop policy if exists "Public can read approved comments" on public.comments;
create policy "Public can read approved comments"
on public.comments
for select
to anon, authenticated
using (approved = true);

drop policy if exists "Public can submit pending comments" on public.comments;
create policy "Public can submit pending comments"
on public.comments
for insert
to anon, authenticated
with check (
  approved = false
  and char_length(trim(username)) between 2 and 40
  and char_length(trim(content)) between 3 and 1200
);

-- لا تنشئ سياسة UPDATE أو DELETE عامة.
-- راجع التعليقات من Table Editor وغيّر approved إلى true للموافقة.
