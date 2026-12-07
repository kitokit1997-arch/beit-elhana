# طبقة البيانات (جاهزة وغير متصلة)

- `data.js` يقرأ `window.BH_DATA = {provider, endpoint}`. الافتراضي `provider: "none"`: التسجيلات بتتحفظ في متصفح العميل بس (`localStorage`)، ولا شيء بيتبعت لأي مكان.
- لتفعيل Google Sheets: انشر `apps-script/Code.gs` وحط الرابط في `endpoint` وخلي `provider: "sheets"`.
- `schema.sql`: نفس الحقول لقاعدة Postgres/SQLite (Neon, Turso, D1) لو احتجت قاعدة حقيقية بعدين.
- بيانات شخصية (اسم وتليفون): محتاجة موافقة العميل (موجودة في الفورم) وسياسة خصوصية قبل التفعيل الفعلي.
