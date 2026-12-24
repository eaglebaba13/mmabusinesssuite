# MMA_BeSuite — Mobile Android APK (Capacitor Wrapper)

This isolated Capacitor Android wrapper loads the live production Coolify app (`https://besuite.makemeartist.com`), so web UI updates deployed to Coolify reflect immediately without rebuilding the APK.

## Prerequisites (for Local APK Compilation)
- **Java JDK 21** (installed: OpenJDK 21)
- **Android Studio** (with Android SDK Platform 37.0 & Build Tools 37.0.0)

## Option 1: Download Debug APK from GitHub Actions
1. Open **Actions → Build MMA_BeSuite Android Debug APK → Run workflow** on `main`.
2. Download the **`mma-besuite-debug-apk`** artifact (`app-debug.apk`).

## Option 2: Build Debug APK via CLI
```powershell
cd mobile-apk
npm install
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```
Output APK:
`mobile-apk/android/app/build/outputs/apk/debug/app-debug.apk`

Transfer `app-debug.apk` to an Android device (or `adb install app/build/outputs/apk/debug/app-debug.apk`) to install directly.

## Option 3: Build Signed Release APK in Android Studio
1. Run `npx cap open android` inside `mobile-apk/` (or open `mobile-apk/android` in Android Studio).
2. Let Android Studio install/sync Android SDK 37 and Gradle dependencies.
3. Click **Build → Generate Signed App Bundle / APK → APK**.
4. Create or select your `.jks` keystore and build the `release` variant.
5. Output signed APK: `mobile-apk/android/app/build/outputs/apk/release/app-release.apk`.
