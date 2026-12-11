#!/usr/bin/env bash
# rebrand-titanium.sh — تطبيق هوية جديدة على فرع Titanium Browser for Android
# الاستخدام: ./tools/rebrand-titanium.sh "<الاسم الجديد>" "<owner>"
# يُشغَّل من جذر المستودع. راجع git diff قبل الالتزام.
set -euo pipefail
NEW="${1:?الاستخدام: ./tools/rebrand-titanium.sh \"<الاسم>\" <owner>}"
OWNER="${2:?owner مطلوب}"
NEW_L="${NEW,,}"
OLD="Titanium"; OLD_L="titanium"

echo "[1/4] معرّف الحزمة (args.gn)"
sed -i "s|chrome_public_manifest_package = \"io.github.jqssun.helium\"|chrome_public_manifest_package = \"${OWNER}.${NEW_L}\"|" args.gn
grep applicationId args.gn || grep chrome_public_manifest_package args.gn

echo "[2/4] سكربت البناء: إضافة استبدال Titanium -> الاسم الجديد (بعد سطور VANADIUM الموجودة)"
if ! grep -q "\"$NEW\"" build.sh; then
  sed -i "/replace \"\$SCRIPT_DIR\/vanadium\/patches\" \"vanadium\" \"titanium\"/a \\
replace \"\$SCRIPT_DIR/vanadium/patches\" \"TITANIUM\" \"${NEW^^}\" ; \\
replace \"\$SCRIPT_DIR/vanadium/patches\" \"Titanium\" \"$NEW\" ; \\
replace \"\$SCRIPT_DIR/vanadium/patches\" \"titanium\" \"$NEW_L\"" build.sh
fi

echo "[3/4] بيانات المتجر (fastlane)"
find fastlane -type f \( -name "*.txt" -o -name "*.yml" \) -exec sed -i "s/$OLD/$NEW/g; s/$OLD_L/$NEW_L/g" {} +

echo "[4/4] الأيقونة"
echo "  استبدل res/icon.svg و res/drawable/themed_app_icon.xml بشعارك ثم أعد البناء."
echo "تم. راجع: git diff --stat"
