plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The key that signs releases. Without it a throwaway debug key is used, and an update cannot replace an older install.
val signingFile: String? = System.getenv("TEAMPRICE_KEYSTORE")?.takeIf { it.isNotBlank() }

android {
    namespace = "com.teamprice.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.teamprice.app"
        minSdk = 26          // Android 8.0: covers older, low-cost phones
        targetSdk = 35
        versionCode = 2
        versionName = "1.0.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (signingFile != null) create("release") {
            storeFile = file(signingFile)
            storePassword = System.getenv("TEAMPRICE_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("TEAMPRICE_KEY_ALIAS") ?: "teamprice"
            keyPassword = System.getenv("TEAMPRICE_KEYSTORE_PASSWORD")
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (signingFile != null) "release" else "debug")
        }
    }

    // Lists the app's translations for Android 13+ per-app language settings.
    androidResources {
        generateLocaleConfig = true
        noCompress += listOf("mp4", "webp", "woff2")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    // The unit tests read the real sentences of the web app.
    testOptions.unitTests.all { it.systemProperty("web", rootProject.file("../web").absolutePath) }

    // The screens are the website's own files, so both always look and work the same.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("webAssets"))
}

val copyWeb by tasks.registering(Sync::class) {
    from(rootProject.file("../web")) { exclude("sw.js", "manifest.webmanifest", "icons/icon-512.png", "icons/mask-*.png", "media/share.jpg", "places/**", "prices/**") }
    into(layout.buildDirectory.dir("webAssets/web"))
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:core-ktx:1.6.1")
    androidTestImplementation("androidx.test.ext:junit-ktx:1.2.1")
}
