# جرد العلامة — المتصفح للهواتف

المواضع المطلوب تغييرها لإعادة التسمية الكاملة:

| الملف | ما فيه | الأداة |
|---|---|---|
| `args.gn` | `chrome_public_manifest_package = "io.github.jqssun.helium"` | الخطوة 1 في `tools/rebrand-almotasafih.sh` |
| `build.sh` | سطور استبدال `VANADIUM→ALMOTASAFIH` (3 أسطر) | تُضاف بعدها أسطر `ALMOTASAFIH→<اسمك>` |
| `res/icon.svg`, `res/drawable/themed_app_icon.xml` | الشعار والأيقونة المتحولة | استبدال يدوي بالشعار الجديد |
| `fastlane/metadata/**` | اسم المتجر والوصف | الخطوة 3 |
| `README.md` | نصوص المستودع | يدوي |

ملاحظات:
- `.gclient` يسحب حزمة الإضافات المُجمّعة من مستودع المنبع (`titanium.crx`) وقت البناء فقط — الأثر غير ظاهر للمستخدم، ويُستبدَل لاحقًا بحزمتنا الخاصة عند بناء إضافات «المتصفح» المُجمّعة (بند مؤجَّل، انظر `ARABIC-ONLY.md`).
- رقع المنبع (`vanadium/`) ملك upstream GrapheneOS — تُحدَّث من مستودع Vanadium، لا تُمس.
- الرخصة GPLv2 تبقى وتُحفظ مع ذكر المصدر في NOTICE.
