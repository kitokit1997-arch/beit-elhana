-- نصوص الموقع المنشورة من القلم، بالفصحى. كل سطر بيتغيّر بس لو لسه على النص القديم
update public.site_content set value = 'بدّل أكلك… <span class="hl">لا عاداتك</span>', updated_at = now()
 where key = 'hero.title' and value = 'بدّل أكلك… <span class="hl">مش عاداتك</span>';
update public.site_content set value = '<b class="em-a">32 وصفة سهلة</b> للإفطار والغداء والحلوى، وكل وصفة ترشدك إلى <b class="em">المنتج المناسب</b> من متجرنا.', updated_at = now()
 where key = 'recipes.lead' and value = '<b class="em-a">32 وصفة سهلة</b> للفطار والغدا والحلو، وكل وصفة بتقولك تستخدم <b class="em">أنهي منتج</b> من عندنا.';
update public.site_content set value = 'نوصّل إلى كل بيت <b class="em">طعامًا طبيعيًا تطمئن له</b>: عسل وزيوت ومكسرات وحبوب من مصادر نعرفها، <b class="em-a">بسعر يناسب كل بيت</b>.', updated_at = now()
 where key = 'about.mission' and value = 'نوصّل لكل بيت <b class="em">أكل طبيعي يطمّنك</b>: عسل وزيوت ومكسرات وحبوب من مصادر نعرفها، <b class="em-a">بسعر على قد البيت</b>.';
update public.site_content set value = 'الطعام الصحي <b class="em-a">ليس حرمانًا</b>. نستبدل بالمعتاد <b class="em">ما هو أهنأ</b>، دون أن نغيّر الطعم الذي اعتاده بيتك.', updated_at = now()
 where key = 'about.message' and value = 'الأكل الصحي <b class="em-a">مش حرمان</b>. بنبدّل الحاجة <b class="em">بحاجة أهنى</b>، من غير ما نغيّر الطعم اللي بيتك متعود عليه.';
