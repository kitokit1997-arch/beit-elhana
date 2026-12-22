# Beit El Hana — site + cashier

مستودع واحد فيه المشروعين:

- `site/` — موقع بيت الهنا (المتجر).
- `pos/` — نظام الكاشير والمخزون.

## النشر على Vercel

- مشروع `beit-elhana-live` بيبني من فرع `main` وفولدر `site/` → https://beit-elhana-live.vercel.app
- مشروع `beit-elhana-pos` بيبني من فرع `main` وفولدر `pos/` → https://beit-elhana-pos.vercel.app

- نسخة واحدة تجمع الاتنين: مشروع Vercel بيبني من جذر المستودع (من غير Root Directory) وبيستخدم `vercel.json`: الموقع على `/` والكاشير على `/pos/`.

أي تعديل في `site/` أو `pos/` على فرع `main` بينزل لوحده على المشروع بتاعه.

## الفروع القديمة

كل فرع قديم محفوظ بتاريخه: `site/main`, `site/site-all`, `site/site-admin`, `site/site-accounts`, `site/db-prices`, و `pos/main`, `pos/open-day`, `pos/site-orders`.
الدفع على أي فرع غير `main` بيعمل نشر تجريبي (preview) مش نشر رسمي.
