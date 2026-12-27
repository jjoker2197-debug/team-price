#!/bin/sh
# Run by .github/workflows/android-test.yml when the virtual phone is up: tests, then screenshots.
adb shell wm size 720x1600; adb shell wm density 280   # the size of a low-cost phone, quicker to draw without a graphics chip
A=android/app/build/outputs/apk
adb shell settings put global hide_error_dialogs 1   # the slow virtual phone's own warnings would cover the app
adb install -r $A/debug/app-debug.apk
adb install -r $A/androidTest/debug/app-debug-androidTest.apk
adb logcat -c
# A diary written while it happens: it stays when the virtual phone stops.
N=$(ls out/live-*.txt 2>/dev/null | wc -l)
adb logcat -v time 2>/dev/null | grep -E --line-buffered "chromium|AndroidRuntime|teamprice|TestRunner|DEBUG|lowmemorykiller|ActivityManager|Watchdog" > "out/live-$N.txt" &
timeout 600 adb shell am instrument -w -e class com.teamprice.app.AppTest#$1 com.teamprice.app.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee out/test.log
timeout 60 adb pull /sdcard/Android/data/com.teamprice.app/files/screens/. out/
timeout 60 adb logcat -d | grep -E " chromium|AndroidRuntime: |WebViewAssetLoader" | tail -n 60 > out/logcat.txt
cat out/logcat.txt
if grep -qE "^OK \\(|^Tests run:" out/test.log; then rm -f out/no-result; fi   # otherwise the phone itself stopped, and gets one more try
grep -q "^OK (" out/test.log
